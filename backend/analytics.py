from sqlalchemy.orm import Session
from sqlalchemy import func
import datetime
from backend.models import AuditLog, User

def get_analytics_summary(db: Session):
    """Aggregate AuditLog metrics for the dashboard summary."""
    # 1. Total Counters
    total_signed = db.query(AuditLog).filter(
        AuditLog.action == "sign", 
        AuditLog.result == "success"
    ).count()
    
    total_verified = db.query(AuditLog).filter(AuditLog.action == "verify").count()
    
    total_tampered = db.query(AuditLog).filter(
        AuditLog.action == "verify", 
        AuditLog.result == "tampered"
    ).count()
    
    # 2. File Format Breakdown
    format_counts = db.query(
        AuditLog.file_format, 
        func.count(AuditLog.id)
    ).filter(AuditLog.action == "sign").group_by(AuditLog.file_format).all()
    
    formats_dict = {fmt or ".unknown": count for fmt, count in format_counts}
    
    # Ensure standard formats are represented
    for ext in [".exe", ".dll", ".msi", ".ps1"]:
        if ext not in formats_dict:
            formats_dict[ext] = 0
            
    # 3. Activity trends (Last 7 days)
    # We retrieve timestamps in python and aggregate to avoid PostgreSQL vs SQLite date formatting differences
    today = datetime.datetime.now(datetime.UTC).replace(tzinfo=None).date()
    start_date = today - datetime.timedelta(days=6)
    
    recent_logs = db.query(AuditLog.action, AuditLog.timestamp).filter(
        AuditLog.timestamp >= datetime.datetime.combine(start_date, datetime.time.min)
    ).all()
    
    timeline = {}
    for i in range(7):
        day = start_date + datetime.timedelta(days=i)
        day_str = day.strftime("%Y-%m-%d")
        timeline[day_str] = {"sign": 0, "verify": 0}
        
    for action, timestamp in recent_logs:
        if timestamp:
            day_str = timestamp.strftime("%Y-%m-%d")
            if day_str in timeline:
                if action in ["sign", "verify"]:
                    timeline[day_str][action] += 1
                    
    timeline_list = [
        {"date": date_str, "sign": vals["sign"], "verify": vals["verify"]}
        for date_str, vals in sorted(timeline.items())
    ]
    
    # 4. Most active signers
    signer_ranking = db.query(
        User.username, 
        func.count(AuditLog.id)
    ).join(AuditLog, AuditLog.user_id == User.id)\
     .filter(AuditLog.action == "sign")\
     .group_by(User.username)\
     .order_by(func.count(AuditLog.id).desc())\
     .limit(5).all()
     
    signers_list = [{"username": username, "count": count} for username, count in signer_ranking]
    
    return {
        "counters": {
            "total_signed": total_signed,
            "total_verified": total_verified,
            "total_tampered": total_tampered,
        },
        "file_formats": formats_dict,
        "timeline": timeline_list,
        "top_signers": signers_list
    }
