import datetime
from sqlalchemy.orm import Session
from backend.models import AuditLog, User

def create_audit_entry(
    db: Session,
    user_id: int | None,
    action: str,
    filename: str,
    file_format: str,
    hash_before: str,
    hash_after: str | None,
    result: str,
    scan_result: str | None = None,
    scan_signature_name: str | None = None,
) -> AuditLog:
    """
    Insert a new audit record into the database using a cryptographic hash chain.
    Ensures log integrity by computing SHA-256(previous_hash + current_entry_data).
    """
    import hashlib
    
    # 1. Fetch the entry_hash of the most recently inserted AuditLog row
    last_row = db.query(AuditLog).order_by(AuditLog.id.desc()).first()
    previous_hash = last_row.entry_hash if last_row else "GENESIS"
    
    # 2. Determine timestamp
    timestamp = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    
    # 3. Concatenate fields as a consistent string format
    u_id_str = str(user_id) if user_id is not None else "None"
    h_after_str = hash_after if hash_after is not None else "None"
    ts_str = timestamp.isoformat()
    
    payload = f"{previous_hash}{u_id_str}{action}{filename}{hash_before}{h_after_str}{result}{ts_str}"
    entry_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    
    # 4. Save new row with hashes
    entry = AuditLog(
        user_id=user_id,
        action=action,
        filename=filename,
        file_format=file_format,
        hash_before=hash_before,
        hash_after=hash_after,
        previous_hash=previous_hash,
        entry_hash=entry_hash,
        result=result,
        scan_result=scan_result,
        scan_signature_name=scan_signature_name,
        timestamp=timestamp,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry

def get_audit_history(db: Session, limit: int = 100, offset: int = 0, search: str | None = None):
    """Retrieve audit records with optional search filter on filename or username."""
    query = db.query(AuditLog).join(User, AuditLog.user_id == User.id, isouter=True)
    
    if search:
        search_filter = f"%{search}%"
        query = query.filter(
            (AuditLog.filename.like(search_filter)) | 
            (User.username.like(search_filter)) |
            (AuditLog.action.like(search_filter)) |
            (AuditLog.result.like(search_filter))
        )
    
    total = query.count()
    records = query.order_by(AuditLog.timestamp.desc()).offset(offset).limit(limit).all()
    
    # Format for JSON response
    result_list = []
    for r in records:
        result_list.append({
            "id": r.id,
            "username": r.user.username if r.user else "CI/CD Pipeline",
            "user_id": r.user_id,
            "action": r.action,
            "filename": r.filename,
            "file_format": r.file_format,
            "hash_before": r.hash_before,
            "hash_after": r.hash_after,
            "result": r.result,
            "scan_result": r.scan_result,
            "scan_signature_name": r.scan_signature_name,
            "timestamp": r.timestamp.isoformat() + "Z" if r.timestamp else None
        })
        
    return {
        "total": total,
        "records": result_list
    }


def verify_audit_integrity(db: Session) -> dict:
    """
    Verify the integrity of the audit log by re-hashing the chain from genesis.
    Returns validation status, list of corrupted row IDs, and reports the first compromised block.
    """
    import hashlib
    rows = db.query(AuditLog).order_by(AuditLog.id.asc()).all()
    
    total_rows = len(rows)
    if total_rows == 0:
        return {
            "integrity": "PASSED",
            "corrupted_row_ids": [],
            "valid": True,
            "total_rows_checked": 0,
            "first_mismatch_row_id": None
        }
        
    corrupted_row_ids = []
    first_mismatch_row_id = None
    expected_previous = "GENESIS"
    
    for row in rows:
        u_id_str = str(row.user_id) if row.user_id is not None else "None"
        h_after_str = row.hash_after if row.hash_after is not None else "None"
        ts_str = row.timestamp.isoformat() if row.timestamp else ""
        
        is_corrupt = False
        # 1. Verify linkage
        if row.previous_hash != expected_previous:
            is_corrupt = True
            
        # 2. Verify hash
        payload = f"{row.previous_hash}{u_id_str}{row.action}{row.filename}{row.hash_before}{h_after_str}{row.result}{ts_str}"
        calculated_hash = hashlib.sha256(payload.encode("utf-8")).hexdigest()
        
        if row.entry_hash != calculated_hash:
            is_corrupt = True
            
        if is_corrupt:
            corrupted_row_ids.append(row.id)
            if first_mismatch_row_id is None:
                first_mismatch_row_id = row.id
                
        # Link expected_previous to this row's entry_hash
        expected_previous = row.entry_hash
        
    integrity_status = "FAILED" if corrupted_row_ids else "PASSED"
    
    return {
        "integrity": integrity_status,
        "corrupted_row_ids": corrupted_row_ids,
        "valid": len(corrupted_row_ids) == 0,
        "total_rows_checked": total_rows,
        "first_mismatch_row_id": first_mismatch_row_id
    }

