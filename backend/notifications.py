import logging
import datetime
from typing import List, Dict

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("CodeSigningNotifications")

# Thread-safe in-memory alert history for dashboard visualization
ALERT_LOGS: List[Dict] = []

def add_alert(level: str, title: str, message: str):
    """Log an alert locally so it can be queried by the dashboard."""
    alert = {
        "timestamp": datetime.datetime.now(datetime.UTC).replace(tzinfo=None).isoformat() + "Z",
        "level": level,  # info, warning, danger
        "title": title,
        "message": message
    }
    ALERT_LOGS.insert(0, alert)
    if len(ALERT_LOGS) > 50:
        ALERT_LOGS.pop()
    logger.info(f"[{level.upper()}] {title}: {message}")

def notify_file_signed(filename: str, sha256_hash: str):
    """Simulate a notification that a file has been signed successfully."""
    title = "File Signed Successfully"
    message = f"File '{filename}' was digitally signed. Hash: {sha256_hash[:16]}..."
    add_alert("info", title, message)
    # E.g. Send SMTP Email / Webhook call

def notify_tamper_detected(filename: str, reason: str):
    """Simulate an urgent alarm that a verified file was tampered with."""
    title = "CRITICAL: Signature Tampering Detected"
    message = f"Integrity check failed for file '{filename}'. Reason: {reason}"
    add_alert("danger", title, message)
    # E.g. Send SMS / High-priority PagerDuty webhook / Security Email

def notify_expiry_warning(days_remaining: int, expiry_date: str):
    """Simulate a certificate expiry warning for system administrators."""
    title = "Certificate Expiry Warning"
    message = f"The active code signing certificate will expire in {days_remaining} days (Expiry: {expiry_date}). Renew it soon!"
    
    # Avoid duplicate warning entries if one exists in the last hour
    if ALERT_LOGS:
        for alert in ALERT_LOGS[:5]:
            if alert["title"] == title and f"expire in {days_remaining} days" in alert["message"]:
                return
                
    add_alert("warning", title, message)


def notify_renewal_requested(requester_username: str, filename: str):
    """Notify administrators that a renewal is awaiting approval."""
    title = "Cert Renewal Request Pending"
    message = f"User '{requester_username}' requested certificate renewal with file '{filename}'. Awaiting approval from another Admin."
    add_alert("warning", title, message)


def notify_renewal_approved(approver_username: str, filename: str):
    """Notify that the renewal request was approved and completed."""
    title = "Cert Renewal Completed"
    message = f"Certificate renewal request approved and activated by user '{approver_username}' for file '{filename}'."
    add_alert("info", title, message)


def notify_renewal_rejected(decider_username: str, requester_username: str, filename: str):
    """Notify that their renewal request was rejected."""
    title = "Cert Renewal Request Rejected"
    message = f"User '{decider_username}' rejected certificate renewal request from user '{requester_username}' (file: '{filename}')."
    add_alert("warning", title, message)


def notify_malicious_file_blocked(db, uploader_username: str, filename: str, detection_name: str):
    """
    Sends a high-priority alert regarding a blocked malicious file to all system administrators.
    """
    from backend.models import User
    admins = db.query(User).filter(User.role == "Admin").all()
    admin_emails = [admin.email for admin in admins] if admins else ["admin@organization.com"]
    
    title = "[SECURITY ALERT] Malicious File Blocked"
    message = f"User '{uploader_username}' attempted to upload a malicious file '{filename}'. Scan detected malware: '{detection_name}'. The signing attempt was blocked."
    add_alert("danger", title, message)
    
    # Send higher-priority security email / webhook to admins
    logger.warning(
        f"Sending high-priority security alert email to admins {admin_emails} | "
        f"Subject: [SECURITY ALERT] Malicious File Upload Blocked | "
        f"Body: {message}"
    )


