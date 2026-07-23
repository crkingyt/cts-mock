import os
import shutil
import tempfile
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Header, UploadFile, status, BackgroundTasks
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
import config
from backend.database import get_db
from backend.models import User
from backend.signing import sign_file
from backend.scanner import scan_file
from backend.audit import create_audit_entry

router = APIRouter(prefix="/api/v1", tags=["External CI/CD"])

def verify_api_key(
    x_api_key: str = Header(..., alias="X-API-Key"),
    db: Session = Depends(get_db)
):
    """
    Authenticate request using the X-API-Key header.
    Validates against the global EXTERNAL_API_KEY config OR a user-specific API key in the DB.
    """
    if x_api_key == config.EXTERNAL_API_KEY:
        admin_user = db.query(User).filter(User.role == "Admin").first()
        return admin_user
        
    user = db.query(User).filter(User.api_key == x_api_key).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key."
        )
        
    if user.role not in ["Admin", "Signer"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"User role '{user.role}' associated with API key lacks signing permission."
        )
        
    return user

def cleanup_temp_dir(temp_dir: str):
    """Clean up temp directory after file transfer completes."""
    try:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
    except Exception:
        pass

@router.post("/sign")
async def external_sign_file(
    background_tasks: BackgroundTasks,
    file: UploadFile,
    user: User = Depends(verify_api_key),
    db: Session = Depends(get_db)
):
    """
    CI/CD endpoint. Uploads a binary, signs it, and returns the signed binary
    directly with before/after hashes in the HTTP response headers.
    """
    file_ext = Path(file.filename).suffix.lower()
    if file_ext not in [".exe", ".dll", ".msi", ".ps1"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension: {file_ext}. Allowed: .exe, .dll, .msi, .ps1"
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
                user_id=user.id if user else None,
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
                user_id=user.id if user else None,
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
                uploader_username=user.username if user else "CI/CD Pipeline",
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
            user_id=user.id if user else None,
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
        
        # Schedule cleanup task
        background_tasks.add_task(cleanup_temp_dir, temp_dir)
        
        return response
    except HTTPException:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise
    except Exception as e:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(e)
        )
