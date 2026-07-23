import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from backend.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    email = Column(String, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="Viewer", nullable=False)  # Admin, Signer, Approver, Viewer
    api_key = Column(String, unique=True, index=True, nullable=True)
    mfa_secret = Column(String, nullable=True)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    email_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.UTC).replace(tzinfo=None))

    # Relationships
    audit_logs = relationship("AuditLog", back_populates="user")
    renewed_certificates = relationship("Certificate", back_populates="renewer")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    action = Column(String, nullable=False)  # sign, verify, renew_cert
    filename = Column(String, nullable=False)
    file_format = Column(String, nullable=False)  # .exe, .dll, .msi, .ps1, or other
    hash_before = Column(String, nullable=False)
    hash_after = Column(String, nullable=True)
    previous_hash = Column(String, nullable=True)
    entry_hash = Column(String, nullable=True)
    result = Column(String, nullable=False)  # success, tampered, failed
    scan_result = Column(String, nullable=True)  # clean, malware_detected, scan_unavailable
    scan_signature_name = Column(String, nullable=True)
    timestamp = Column(DateTime, default=lambda: datetime.datetime.now(datetime.UTC).replace(tzinfo=None))


    # Relationships
    user = relationship("User", back_populates="audit_logs")

class Certificate(Base):
    __tablename__ = "certificates"

    id = Column(Integer, primary_key=True, index=True)
    thumbprint = Column(String, unique=True, index=True, nullable=False)
    issuer = Column(String, nullable=False)
    valid_from = Column(DateTime, nullable=False)
    valid_to = Column(DateTime, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    renewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    renewed_at = Column(DateTime, nullable=True)

    # Relationships
    renewer = relationship("User", back_populates="renewed_certificates")


class CertRenewalRequest(Base):
    """
    Represents a request for renewing the active signing certificate.
    Enforces two-admin approval flow to prevent unilateral modification of critical trust anchors.
    """
    __tablename__ = "cert_renewal_requests"

    id = Column(Integer, primary_key=True, index=True)
    requested_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    new_cert_file_path = Column(String, nullable=False)
    status = Column(String, default="pending", nullable=False)  # pending, approved, rejected
    approved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    requested_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.UTC).replace(tzinfo=None), nullable=False)
    decided_at = Column(DateTime, nullable=True)

    # Relationships
    requester = relationship("User", foreign_keys=[requested_by])
    approver = relationship("User", foreign_keys=[approved_by])
