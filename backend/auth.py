from datetime import datetime, timedelta, UTC
from typing import List, Optional
import io
import base64
import inspect
import pyotp
import qrcode
from fastapi import Depends, HTTPException, status, APIRouter
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel
import jwt
from bcrypt import hashpw, gensalt, checkpw
from sqlalchemy.orm import Session
import config
from backend.database import get_db
from backend.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/login", auto_error=False)

router = APIRouter(prefix="/auth", tags=["auth"])

class MfaVerifyRequest(BaseModel):
    code: str

class MfaLoginVerifyRequest(BaseModel):
    mfa_pending_token: str
    code: str

def hash_password(password: str) -> str:
    """Hash password using bcrypt."""
    pw_bytes = password.encode('utf-8')
    return hashpw(pw_bytes, gensalt()).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify standard text password against stored bcrypt hash."""
    try:
        return checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))
    except Exception:
        return False

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Generate JWT containing custom user claims."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(UTC).replace(tzinfo=None) + expires_delta
    else:
        expire = datetime.now(UTC).replace(tzinfo=None) + timedelta(minutes=config.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, config.JWT_SECRET, algorithm=config.JWT_ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> Optional[dict]:
    """Decode JWT and return payload or None if invalid."""
    try:
        payload = jwt.decode(token, config.JWT_SECRET, algorithms=[config.JWT_ALGORITHM])
        return payload
    except (jwt.PyJWTError, Exception):
        return None

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    """FastAPI dependency to extract JWT and return database user record."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise credentials_exception
    
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
        
    username: str = payload.get("sub")
    if username is None:
        raise credentials_exception
        
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise credentials_exception
    return user

class RoleChecker:
    """FastAPI route guard to restrict endpoints based on roles."""
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation not permitted. Required roles: {self.allowed_roles}. Your role: {current_user.role}"
            )
        return current_user


@router.post("/mfa/setup")
def mfa_setup(
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Generate a new TOTP secret for an administrator.
    This is the first step in setting up Multi-Factor Authentication (MFA).
    The secret is saved to the user record, but MFA remains disabled until verified.
    """
    secret = pyotp.random_base32()
    current_user.mfa_secret = secret
    db.commit()

    totp = pyotp.TOTP(secret)
    provisioning_uri = totp.provisioning_uri(
        name=current_user.username,
        issuer_name="Governed Code-Signing Platform"
    )

    qr = qrcode.QRCode(version=1, box_size=10, border=5)
    qr.add_data(provisioning_uri)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")

    buffered = io.BytesIO()
    save_kwargs = {}
    if "format" in inspect.signature(img.save).parameters:
        save_kwargs["format"] = "PNG"
    img.save(buffered, **save_kwargs)
    qr_base64 = base64.b64encode(buffered.getvalue()).decode("utf-8")
    qr_code_image = f"data:image/png;base64,{qr_base64}"

    return {
        "provisioning_uri": provisioning_uri,
        "qr_code": qr_code_image,
        "secret": secret
    }


@router.post("/mfa/verify-setup")
def mfa_verify_setup(
    payload: MfaVerifyRequest,
    current_user: User = Depends(RoleChecker(["Admin"])),
    db: Session = Depends(get_db)
):
    """
    Verify the 6-digit code from the authenticator app to complete MFA setup.
    If the code is verified, the administrator's account is flagged as having MFA enabled.
    """
    if not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA setup has not been initiated.")

    totp = pyotp.TOTP(current_user.mfa_secret)
    if totp.verify(payload.code):
        current_user.mfa_enabled = True
        db.commit()
        return {"status": "success", "message": "MFA enabled successfully."}
    else:
        raise HTTPException(status_code=400, detail="Invalid verification code.")


@router.post("/mfa/login-verify")
def mfa_login_verify(
    payload: MfaLoginVerifyRequest,
    db: Session = Depends(get_db)
):
    """
    Verify the 6-digit TOTP code during sign-in using the short-lived MFA pending token.
    If code is correct, issues the final full-access JWT access token.
    """
    token_data = decode_access_token(payload.mfa_pending_token)
    if not token_data or not token_data.get("mfa_stage"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired MFA pending token."
        )

    username = token_data.get("sub")
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found."
        )

    if not user.mfa_secret:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MFA secret not found for user."
        )

    totp = pyotp.TOTP(user.mfa_secret)
    if not totp.verify(payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MFA verification code."
        )

    access_token = create_access_token(data={"sub": user.username, "role": user.role})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "username": user.username,
        "role": user.role,
        "email_verified": user.email_verified
    }

