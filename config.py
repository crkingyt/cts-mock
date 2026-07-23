import os
from pathlib import Path

# Paths
BASE_DIR = Path(__file__).resolve().parent
CERTS_DIR = BASE_DIR / "certs"
CERTS_DIR.mkdir(exist_ok=True)

# Database
# Default to SQLite for immediate usability, swap to PostgreSQL via environment variable
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./code_signing.db")

# Security
JWT_SECRET = os.getenv("JWT_SECRET", "super-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 24 * 60  # 1 day

# Code Signing Settings
SIGNTOOL_PATH = os.getenv(
    "SIGNTOOL_PATH",
    r"C:\Program Files (x86)\Windows Kits\10\bin\10.0.18362.0\x64\signtool.exe"
)
PFX_PATH = os.getenv("PFX_PATH", str(CERTS_DIR / "active_cert.pfx"))
PFX_PASSWORD = os.getenv("PFX_PASSWORD", "CodeSigningPassword2026")
TSA_URL = os.getenv("TSA_URL", "http://timestamp.digicert.com")

# External CI/CD API Integration
EXTERNAL_API_KEY = os.getenv("EXTERNAL_API_KEY", "ci-cd-secure-api-key-99823")

# Governance & Files
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "500"))
CERT_EXPIRY_THRESHOLD_DAYS = int(os.getenv("CERT_EXPIRY_THRESHOLD_DAYS", "30"))

# ClamAV settings
CLAMAV_HOST = os.getenv("CLAMAV_HOST", "localhost")
CLAMAV_PORT = int(os.getenv("CLAMAV_PORT", "3310"))
CLAMAV_MOCK = os.getenv("CLAMAV_MOCK", "True" if "sqlite" in DATABASE_URL else "False").lower() == "true"

# Notifications Mock Config
ALERT_EMAIL_RECIPIENT = os.getenv("ALERT_EMAIL_RECIPIENT", "admin@organization.com")
SMTP_SERVER = os.getenv("SMTP_SERVER", "localhost")
SMTP_PORT = int(os.getenv("SMTP_PORT", "1025"))

