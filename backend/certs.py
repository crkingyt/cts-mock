import os
import datetime
import hashlib
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import pkcs12, BestAvailableEncryption
from sqlalchemy.orm import Session
import config
from backend.models import Certificate, User
from backend.notifications import notify_expiry_warning

def generate_self_signed_pfx(pfx_path: str, password: str):
    """
    Programmatically generate a self-signed ECC (P-256) certificate with
    Code Signing Extended Key Usage (EKU) and save it as a PKCS12/PFX file.
    This replaces external command requirements with high-performance python cryptography.
    """
    # 1. Generate EC private key (P-256 / prime256v1)
    private_key = ec.generate_private_key(ec.SECP256R1())
    
    # 2. Setup certificate details
    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COMMON_NAME, "Governed Code Signing Org"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Internal Security Services"),
        x509.NameAttribute(NameOID.COUNTRY_NAME, "US"),
    ])
    
    now = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    builder = x509.CertificateBuilder()\
        .subject_name(subject)\
        .issuer_name(issuer)\
        .public_key(private_key.public_key())\
        .serial_number(x509.random_serial_number())\
        .not_valid_before(now - datetime.timedelta(days=1))\
        .not_valid_after(now + datetime.timedelta(days=365))\
        .add_extension(
            x509.BasicConstraints(ca=False, path_length=None), critical=True
        )\
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False
            ), critical=True
        )\
        .add_extension(
            x509.ExtendedKeyUsage([x509.oid.ExtendedKeyUsageOID.CODE_SIGNING]), critical=True
        )
        
    certificate = builder.sign(private_key, hashes.SHA256())
    
    # 3. Serialize as PKCS12 (PFX)
    pfx_data = pkcs12.serialize_key_and_certificates(
        name=b"GovernedCodeSigning",
        key=private_key,
        cert=certificate,
        cas=None,
        encryption_algorithm=BestAvailableEncryption(password.encode('utf-8'))
    )
    
    # 4. Save to disk
    with open(pfx_path, "wb") as f:
        f.write(pfx_data)

def load_pfx_metadata(pfx_path: str, password: str) -> dict:
    """Read a PKCS12/PFX file to parse issuer, dates, and thumbprint."""
    if not os.path.exists(pfx_path):
        raise FileNotFoundError(f"PFX file not found: {pfx_path}")
        
    with open(pfx_path, "rb") as f:
        pfx_data = f.read()
        
    private_key, certificate, additional_certs = pkcs12.load_key_and_certificates(
        pfx_data, password.encode('utf-8')
    )
    
    # Handle older vs newer cryptography datetime methods
    try:
        valid_from = certificate.not_valid_before_utc
        valid_to = certificate.not_valid_after_utc
    except AttributeError:
        # Fallback for older cryptography versions
        valid_from = certificate.not_valid_before
        valid_to = certificate.not_valid_after
        
    # Standardize timezones
    if valid_from.tzinfo:
        valid_from = valid_from.replace(tzinfo=None)
    if valid_to.tzinfo:
        valid_to = valid_to.replace(tzinfo=None)

    # Compute certificate thumbprint (SHA-256 fingerprint)
    fingerprint = certificate.fingerprint(hashes.SHA256())
    thumbprint = fingerprint.hex().upper()
    
    # Form simplified issuer string
    issuer_components = certificate.issuer.get_attributes_for_oid(NameOID.COMMON_NAME)
    issuer_name = issuer_components[0].value if issuer_components else "Unknown Issuer"
    
    return {
        "issuer": issuer_name,
        "valid_from": valid_from,
        "valid_to": valid_to,
        "thumbprint": thumbprint
    }

def check_active_cert_expiry(db: Session) -> dict:
    """
    Check the active certificate's expiry date.
    Sends alerts if the certificate is within the warning threshold.
    """
    if not os.path.exists(config.PFX_PATH):
        return {"status": "no_cert", "message": "No active certificate file on server"}

    try:
        metadata = load_pfx_metadata(config.PFX_PATH, config.PFX_PASSWORD)
        expiry_date = metadata["valid_to"]
        days_remaining = (expiry_date - datetime.datetime.now(datetime.UTC).replace(tzinfo=None)).days
        
        status = "valid"
        if days_remaining <= 0:
            status = "expired"
        elif days_remaining <= config.CERT_EXPIRY_THRESHOLD_DAYS:
            status = "warning"
            # Trigger alert
            notify_expiry_warning(days_remaining, expiry_date.strftime("%Y-%m-%d"))
            
        return {
            "status": status,
            "days_remaining": max(0, days_remaining),
            "expiry_date": expiry_date.isoformat() + "Z",
            "issuer": metadata["issuer"],
            "thumbprint": metadata["thumbprint"]
        }
    except Exception as e:
        return {"status": "error", "message": f"Failed to check certificate: {str(e)}"}

def sync_pfx_with_db(db: Session, user_id: int | None = None) -> Certificate:
    """
    Ensure the active database certificate record matches the physical active_cert.pfx file.
    Adds a new row if the thumbprint has changed.
    """
    metadata = load_pfx_metadata(config.PFX_PATH, config.PFX_PASSWORD)
    thumbprint = metadata["thumbprint"]
    
    # Check if this certificate is already logged in the DB
    existing_cert = db.query(Certificate).filter(Certificate.thumbprint == thumbprint).first()
    
    if existing_cert:
        # Ensure it is marked as active, and others are deactivated
        db.query(Certificate).filter(Certificate.thumbprint != thumbprint).update({"is_active": False})
        existing_cert.is_active = True
        db.commit()
        return existing_cert
        
    # Deactivate other certificates
    db.query(Certificate).update({"is_active": False})
    
    # Create new active certificate record
    db_cert = Certificate(
        thumbprint=thumbprint,
        issuer=metadata["issuer"],
        valid_from=metadata["valid_from"],
        valid_to=metadata["valid_to"],
        is_active=True,
        renewed_by=user_id,
        renewed_at=datetime.datetime.now(datetime.UTC).replace(tzinfo=None) if user_id else None
    )
    db.add(db_cert)
    db.commit()
    db.refresh(db_cert)
    return db_cert

def renew_certificate(db: Session, user_id: int, uploaded_pfx_bytes: bytes = None) -> Certificate:
    """
    Renew the certificate. If uploaded_pfx_bytes is provided, writes it to disk.
    Otherwise, programmatically generates a new ECC P-256 self-signed certificate.
    """
    if uploaded_pfx_bytes:
        # Back up existing cert
        if os.path.exists(config.PFX_PATH):
            backup_path = f"{config.PFX_PATH}.bak-{datetime.datetime.now(datetime.UTC).replace(tzinfo=None).strftime('%Y%m%d%H%M%S')}"
            try:
                os.rename(config.PFX_PATH, backup_path)
            except Exception:
                pass
                
        with open(config.PFX_PATH, "wb") as f:
            f.write(uploaded_pfx_bytes)
    else:
        # Programmatically generate
        generate_self_signed_pfx(config.PFX_PATH, config.PFX_PASSWORD)
        
    # Sync with DB
    db_cert = sync_pfx_with_db(db, user_id)
    return db_cert
