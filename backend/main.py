import os
import shutil
import tempfile
import asyncio
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File, Form, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session
from typing import List, Optional

import config
from backend.database import engine, Base, SessionLocal, get_db
from backend.models import User, AuditLog, Certificate
from backend.auth import (
    hash_password, verify_password, create_access_token, get_current_user, RoleChecker,
    router as auth_router
)
from backend.signing import sign_file, verify_file
from backend.scanner import scan_file
from backend.certs import (
    check_active_cert_expiry, renew_certificate, sync_pfx_with_db
)
from backend.audit import get_audit_history, create_audit_entry, verify_audit_integrity
from backend.analytics import get_analytics_summary
from backend.notifications import ALERT_LOGS
from backend.api_external import router as external_router

# Initialize Database tables
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Governed Code-Signing Platform",
    description="Secure cryptographic file signing, integrity verification, and audit logs.",
    version="1.0.0"
)

# CORS Configuration for frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-File-Hash-Before", "X-File-Hash-After", "X-Signing-Result"],
)

# Mount routers
app.include_router(auth_router)
app.include_router(external_router)

# ----------------------------------------------------
# Pydantic Schemas
# ----------------------------------------------------
class UserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str
    role: Optional[str] = "Viewer"  # Admin, Signer, Approver, Viewer

class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    role: str
    api_key: Optional[str] = None
    mfa_enabled: Optional[bool] = False
    email_verified: Optional[bool] = False
    
    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: Optional[str] = None
    token_type: Optional[str] = None
    username: str
    role: str
    mfa_required: Optional[bool] = False
    mfa_pending_token: Optional[str] = None
    email_verified: Optional[bool] = False

class RoleUpdate(BaseModel):
    role: str

# ----------------------------------------------------
# Startup Initialization & Seeding
# ----------------------------------------------------
@app.on_event("startup")
async def startup_event():
    db = SessionLocal()
    try:
        # Ensure email_verified column exists in database
        try:
            from sqlalchemy import text
            db.execute(text("ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT 0"))
            db.commit()
        except Exception:
            db.rollback()

        # Ensure scan_result and scan_signature_name columns exist in audit_logs
        try:
            from sqlalchemy import text
            db.execute(text("ALTER TABLE audit_logs ADD COLUMN scan_result VARCHAR"))
            db.commit()
        except Exception:
            db.rollback()

        try:
            from sqlalchemy import text
            db.execute(text("ALTER TABLE audit_logs ADD COLUMN scan_signature_name VARCHAR"))
            db.commit()
        except Exception:
            db.rollback()

        # 1. Seed Demo Users if they do not exist
        demo_users = [
            ("admin", "admin@organization.com", "admin123", "Admin", "admin-key-777"),
            ("signer", "signer@organization.com", "signer123", "Signer", "signer-key-111"),
            ("approver", "approver@organization.com", "approver123", "Approver", "approver-key-222"),
            ("viewer", "viewer@organization.com", "viewer123", "Viewer", "viewer-key-333")
        ]
        for username, email, pw, role, api_key in demo_users:
            existing = db.query(User).filter(User.username == username).first()
            if not existing:
                user = User(
                    username=username,
                    email=email,
                    hashed_password=hash_password(pw),
                    role=role,
                    api_key=api_key
                )
                db.add(user)
        db.commit()

        # 2. Check and generate active certificate if missing
        if not os.path.exists(config.PFX_PATH):
            print("No active certificate found. Programmatically generating P-256 self-signed code-signing certificate...")
            from backend.certs import generate_self_signed_pfx
            generate_self_signed_pfx(config.PFX_PATH, config.PFX_PASSWORD)
            print(f"Self-signed code-signing cert generated at {config.PFX_PATH}")
            
        # Synchronize certificate with DB
        sync_pfx_with_db(db)
        
        # 3. Start background scheduler for certificate expiration checks
        asyncio.create_task(run_daily_expiry_check())
    except Exception as e:
        print(f"Error during startup setup: {e}")
    finally:
        db.close()

async def run_daily_expiry_check():
    """Background loop that evaluates certificate expiry once per day."""
    while True:
        db = SessionLocal()
        try:
            check_active_cert_expiry(db)
        except Exception as e:
            print(f"Error in background expiry check: {e}")
        finally:
            db.close()
        await asyncio.sleep(24 * 3600)  # Repeat every 24 hours

def cleanup_temp_dir(temp_dir: str):
    """Utility to clean up folders after serving responses."""
    try:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
    except Exception:
        pass

# ----------------------------------------------------
# Authentication Endpoints
# ----------------------------------------------------
@app.post("/signup", response_model=UserResponse)
def signup(user_in: UserCreate, db: Session = Depends(get_db)):
    """Create a new user account."""
    existing_user = db.query(User).filter(User.username == user_in.username).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Username already exists")
        
    valid_roles = ["Admin", "Signer", "Approver", "Viewer"]
    role = user_in.role if user_in.role in valid_roles else "Viewer"
    
    # Simple auto-generated api-key
    api_key_str = f"{user_in.username}-key-{os.urandom(4).hex()}"

    new_user = User(
        username=user_in.username,
        email=user_in.email,
        hashed_password=hash_password(user_in.password),
        role=role,
        api_key=api_key_str
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@app.post("/login", response_model=TokenResponse)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Authenticate user credentials and issue JWT access token or require MFA."""
    user = db.query(User).filter(User.username == form_data.username).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    # Check if MFA is required (Admin role and mfa_enabled is True)
    from datetime import timedelta
    if user.role == "Admin" and user.mfa_enabled:
        mfa_pending_token = create_access_token(
            data={"sub": user.username, "role": user.role, "mfa_stage": True},
            expires_delta=timedelta(minutes=5)
        )
        return {
            "username": user.username,
            "role": user.role,
            "mfa_required": True,
            "mfa_pending_token": mfa_pending_token
        }
        
    access_token = create_access_token(data={"sub": user.username, "role": user.role})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "username": user.username,
        "role": user.role,
        "mfa_required": False,
        "email_verified": user.email_verified
    }

@app.get("/users/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Fetch the active user's account info."""
    return current_user

@app.post("/users/verify-email")
def verify_email(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Mark the user's email as verified."""
    current_user.email_verified = True
    db.commit()
    return {"status": "success", "message": "Email verified successfully.", "email_verified": True}

# ----------------------------------------------------
# Core Signing and Verification Endpoints
# ----------------------------------------------------
@app.post("/sign")
async def portal_sign_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(RoleChecker(["Admin", "Signer"])),
    db: Session = Depends(get_db)
):
    """
    Dashboard sign service. Accepts binary upload, signs, logs audit trail,
    and streams back the signed file with SHA-256 header tags.
    """
    file_ext = Path(file.filename).suffix.lower()
    if file_ext not in [".exe", ".dll", ".msi", ".ps1"]:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid file extension {file_ext}. Only .exe, .dll, .msi, and .ps1 files are supported."
        )

    temp_dir = tempfile.mkdtemp()
    temp_file_path = Path(temp_dir) / file.filename
    
    try:
        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        # 1. Run Pre-signing Malware/Integrity Scan
        try:
            scan_res = scan_file(str(temp_file_path))
        except Exception as e:
            # Fail-closed
            from backend.signing import calculate_sha256
            hash_before = calculate_sha256(temp_file_path)
            create_audit_entry(
                db=db,
                user_id=current_user.id,
                action="scan_blocked",
                filename=file.filename,
                file_format=file_ext,
                hash_before=hash_before,
                hash_after=None,
                result="failed",
                scan_result="scan_unavailable",
                scan_signature_name=None
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Malware scan service unavailable - signing blocked for safety. Contact Admin."
            )
            
        if not scan_res["clean"]:
            # Malware detected: Log, notify, and reject
            from backend.signing import calculate_sha256
            hash_before = calculate_sha256(temp_file_path)
            
            create_audit_entry(
                db=db,
                user_id=current_user.id,
                action="scan_blocked",
                filename=file.filename,
                file_format=file_ext,
                hash_before=hash_before,
                hash_after=None,
                result="failed",
                scan_result="malware_detected",
                scan_signature_name=scan_res["signature_name"]
            )
            
            from backend.notifications import notify_malicious_file_blocked
            notify_malicious_file_blocked(
                db=db,
                uploader_username=current_user.username,
                filename=file.filename,
                detection_name=scan_res["signature_name"] or "Unknown Malware"
            )
            
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="File failed malware scan and was NOT signed. This attempt has been logged and Admins have been notified."
            )
            
        # 2. Proceed with signing if clean
        result = sign_file(
            db=db,
            user_id=current_user.id,
            file_path=temp_file_path,
            filename=file.filename,
            scan_result="clean"
        )
        
        original_filename = file.filename or "file.bin"
        file_ext = Path(original_filename).suffix.lower()
        stem = Path(original_filename).stem
        signed_filename = f"{stem}_signed{file_ext}"

        response = FileResponse(
            path=temp_file_path,
            filename=signed_filename,
            media_type="application/octet-stream"
        )
        response.headers["X-File-Hash-Before"] = result["hash_before"]
        response.headers["X-File-Hash-After"] = result["hash_after"]
        response.headers["X-Signing-Result"] = result["result"]
        
        background_tasks.add_task(cleanup_temp_dir, temp_dir)
        return response
    except HTTPException:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise
    except Exception as e:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/verify")
async def portal_verify_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Verify upload file signature integrity and log audit outcomes."""
    file_ext = Path(file.filename).suffix.lower()
    if file_ext not in [".exe", ".dll", ".msi", ".ps1"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported verification format: {file_ext}"
        )
        
    temp_dir = tempfile.mkdtemp()
    temp_file_path = Path(temp_dir) / file.filename
    
    try:
        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        report = verify_file(
            db=db,
            user_id=current_user.id,
            file_path=temp_file_path,
            filename=file.filename
        )
        
        background_tasks.add_task(cleanup_temp_dir, temp_dir)
        return report
    except Exception as e:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise HTTPException(status_code=500, detail=str(e))

# ----------------------------------------------------
# Dashboard & Audit Log Endpoints
# ----------------------------------------------------
@app.get("/analytics/summary")
def get_dashboard_analytics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Aggregate dashboard metrics."""
    return get_analytics_summary(db)

@app.get("/audit/history")
def get_audit_logs(
    limit: int = 50,
    offset: int = 0,
    search: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieve filtered, paginated audit logs."""
    return get_audit_history(db, limit, offset, search)


@app.get("/audit/verify-integrity")
def verify_audit_log_integrity(
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Evaluate the cryptographic chain-of-trust across the entire audit log.
    Validates previous_hash and entry_hash linkages to identify tampering.
    """
    return verify_audit_integrity(db)


# ----------------------------------------------------
# Certificate Management Endpoints
# ----------------------------------------------------
@app.get("/certs/info")
def get_active_cert_info(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Check active cert expiry status and metadata details."""
    return check_active_cert_expiry(db)

@app.get("/certs/history")
def get_certs_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get historical records of all certificates utilized in this platform."""
    certs = db.query(Certificate).order_by(Certificate.valid_to.desc()).all()
    return [{
        "id": c.id,
        "thumbprint": c.thumbprint,
        "issuer": c.issuer,
        "valid_from": c.valid_from.isoformat() + "Z",
        "valid_to": c.valid_to.isoformat() + "Z",
        "is_active": c.is_active,
        "renewed_by": c.renewer.username if c.renewer else "System Setup",
        "renewed_at": c.renewed_at.isoformat() + "Z" if c.renewed_at else None
    } for c in certs]

@app.post("/certs/renew")
async def force_cert_renewal(
    file: Optional[UploadFile] = File(None),
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Renew active code-signing certificate.
    Admin can trigger programmatic renewal (self-signed).
    Direct certificate file upload is disabled (requires two-step request).
    """
    if file:
        raise HTTPException(
            status_code=400,
            detail="Direct certificate file upload is disabled. Please submit a renewal request via /certs/renew/request for dual-administrator approval."
        )
    try:
        new_cert = renew_certificate(
            db=db,
            user_id=current_user.id,
            uploaded_pfx_bytes=None
        )
        
        # Log audit entry
        create_audit_entry(
            db=db,
            user_id=current_user.id,
            action="renew_cert",
            filename="EC-P256-Auto-Renewal",
            file_format=".pfx",
            hash_before=new_cert.thumbprint,
            hash_after=new_cert.thumbprint,
            result="success"
        )
        
        return {
            "status": "success",
            "message": "Certificate renewed successfully",
            "cert": {
                "thumbprint": new_cert.thumbprint,
                "issuer": new_cert.issuer,
                "valid_to": new_cert.valid_to.isoformat() + "Z"
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Renewal failed: {str(e)}")


@app.post("/certs/renew/request")
async def request_cert_renewal(
    file: UploadFile = File(...),
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Request a certificate renewal. Saves the uploaded new PFX file to a pending folder,
    creates a renewal request in the database, and notifies other administrators.
    """
    import uuid
    from backend.models import CertRenewalRequest
    from backend.notifications import notify_renewal_requested
    
    pending_dir = Path("backend/pending")
    pending_dir.mkdir(parents=True, exist_ok=True)
    
    file_id = str(uuid.uuid4())
    filename = file.filename or "uploaded_cert.pfx"
    if not filename.lower().endswith(".pfx"):
        raise HTTPException(status_code=400, detail="Only .pfx files are supported for certificate renewal.")
        
    saved_file_path = pending_dir / f"{file_id}_{filename}"
    
    try:
        content = await file.read()
        with open(saved_file_path, "wb") as f:
            f.write(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save certificate file: {str(e)}")
        
    # Validate uploaded PFX
    try:
        from backend.certs import load_pfx_metadata
        load_pfx_metadata(str(saved_file_path), config.PFX_PASSWORD)
    except Exception as e:
        if saved_file_path.exists():
            try:
                os.remove(saved_file_path)
            except Exception:
                pass
        raise HTTPException(
            status_code=400,
            detail=f"Invalid PFX certificate: {str(e)}"
        )

    req = CertRenewalRequest(
        requested_by=current_user.id,
        new_cert_file_path=str(saved_file_path),
        status="pending"
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    
    notify_renewal_requested(current_user.username, filename)
    
    return {
        "status": "success",
        "message": "Certificate renewal request submitted. Awaiting approval from another Admin.",
        "request_id": req.id
    }


@app.get("/certs/renew/pending")
def get_pending_renewals(
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    List all pending certificate renewal requests for review.
    """
    from backend.models import CertRenewalRequest
    requests = db.query(CertRenewalRequest).filter(CertRenewalRequest.status == "pending").order_by(CertRenewalRequest.requested_at.desc()).all()
    
    return [{
        "id": r.id,
        "requested_by_id": r.requested_by,
        "requested_by_username": r.requester.username if r.requester else "Unknown",
        "new_cert_file_path": r.new_cert_file_path,
        "filename": Path(r.new_cert_file_path).name.split("_", 1)[-1],
        "status": r.status,
        "requested_at": r.requested_at.isoformat() + "Z"
    } for r in requests]


@app.post("/certs/renew/{request_id}/approve")
def approve_cert_renewal(
    request_id: int,
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Approve a pending certificate renewal request.
    Must be executed by a different Admin than the requester.
    Activates the certificate and notifies the organization.
    """
    import datetime
    from backend.models import CertRenewalRequest
    from backend.notifications import notify_renewal_approved
    
    req = db.query(CertRenewalRequest).filter(CertRenewalRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Renewal request not found.")
        
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request is not pending. Current status: {req.status}")
        
    if req.requested_by == current_user.id:
        raise HTTPException(
            status_code=403,
            detail="Operation Forbidden: You cannot approve your own certificate renewal request. Dual-control governance requires another administrator's approval."
        )
        
    if not os.path.exists(req.new_cert_file_path):
        raise HTTPException(status_code=404, detail="Pending certificate file not found on disk.")
        
    try:
        with open(req.new_cert_file_path, "rb") as f:
            pfx_bytes = f.read()
            
        new_cert = renew_certificate(
            db=db,
            user_id=current_user.id,
            uploaded_pfx_bytes=pfx_bytes
        )
        
        filename = Path(req.new_cert_file_path).name.split("_", 1)[-1]
        create_audit_entry(
            db=db,
            user_id=current_user.id,
            action="renew_cert",
            filename=filename,
            file_format=".pfx",
            hash_before=new_cert.thumbprint,
            hash_after=new_cert.thumbprint,
            result="success"
        )
        
        req.status = "approved"
        req.approved_by = current_user.id
        req.decided_at = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
        
        db.commit()
        
        notify_renewal_approved(current_user.username, filename)
        
        return {
            "status": "success",
            "message": "Certificate renewal request approved and activated successfully.",
            "cert": {
                "thumbprint": new_cert.thumbprint,
                "issuer": new_cert.issuer,
                "valid_to": new_cert.valid_to.isoformat() + "Z"
            }
        }
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Approval failed during certificate deployment: {str(e)}")


@app.post("/certs/renew/{request_id}/reject")
def reject_cert_renewal(
    request_id: int,
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Reject a pending certificate renewal request.
    Must be executed by a different Admin than the requester.
    Deletes the pending file and marks the request status as rejected.
    """
    import datetime
    from backend.models import CertRenewalRequest
    from backend.notifications import notify_renewal_rejected
    
    req = db.query(CertRenewalRequest).filter(CertRenewalRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Renewal request not found.")
        
    if req.status != "pending":
        raise HTTPException(status_code=400, detail=f"Request is not pending. Current status: {req.status}")
        
    if req.requested_by == current_user.id:
        raise HTTPException(
            status_code=403,
            detail="Operation Forbidden: You cannot reject your own certificate renewal request."
        )
        
    if os.path.exists(req.new_cert_file_path):
        try:
            os.remove(req.new_cert_file_path)
        except Exception:
            pass
            
    req.status = "rejected"
    req.approved_by = current_user.id
    req.decided_at = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    db.commit()
    
    filename = Path(req.new_cert_file_path).name.split("_", 1)[-1]
    notify_renewal_rejected(
        decider_username=current_user.username,
        requester_username=req.requester.username if req.requester else "Unknown",
        filename=filename
    )
    
    return {
        "status": "success",
        "message": "Certificate renewal request rejected."
    }


# ----------------------------------------------------
# Notification Feed Endpoint
# ----------------------------------------------------
@app.get("/certs/alerts")
def get_active_alerts(current_user: User = Depends(get_current_user)):
    """Fetch active notifications feed."""
    return ALERT_LOGS

# ----------------------------------------------------
# Governance Role Control Endpoints
# ----------------------------------------------------
@app.get("/users")
def get_all_users(current_user: User = Depends(RoleChecker(["Admin"])), db: Session = Depends(get_db)):
    """Get list of users (Admin only)."""
    users = db.query(User).order_by(User.id.asc()).all()
    return [{
        "id": u.id,
        "username": u.username,
        "email": u.email,
        "role": u.role,
        "api_key": u.api_key,
        "created_at": u.created_at.isoformat() + "Z"
    } for u in users]

@app.post("/users/{target_id}/role")
def update_user_role(
    target_id: int,
    role_update: RoleUpdate,
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """Modify role permissions for an organization member (Admin only)."""
    valid_roles = ["Admin", "Signer", "Approver", "Viewer"]
    if role_update.role not in valid_roles:
        raise HTTPException(status_code=400, detail=f"Invalid role. Select from: {valid_roles}")
        
    target_user = db.query(User).filter(User.id == target_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")
        
    if target_user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Admins cannot change their own roles.")
        
    target_user.role = role_update.role
    db.commit()
    return {"status": "success", "message": f"User '{target_user.username}' role updated to {role_update.role}"}

@app.post("/users/api-key")
def regenerate_my_api_key(
    current_user: User = Depends(RoleChecker(["Admin", "Signer"])),
    db: Session = Depends(get_db)
):
    """Regenerate private API key for CI/CD authentication."""
    new_key = f"{current_user.username}-key-{os.urandom(8).hex()}"
    current_user.api_key = new_key
    db.commit()
    return {"status": "success", "api_key": new_key}
