import os
import datetime
import clamd
import config

def scan_file(file_path: str) -> dict:
    """
    Scans a file for malware before it is signed.
    
    This function implements a pre-signing check using ClamAV. Code signing only
    guarantees the identity of the signer and that the file has not been modified
    since signing. It does NOT guarantee that the code is safe or clean of malware.
    Thus, performing a malware scan immediately before signing ensures that the
    organization does not sign and authenticate malicious software, which would
    compromise the trust of the organization's certificate.

    Args:
        file_path (str): The absolute path to the file to scan.

    Returns:
        dict: A dictionary containing:
            - "clean" (bool): True if no malware is detected, False otherwise.
            - "signature_name" (str | None): The name of the detected malware, or None.
            - "scan_engine" (str): "ClamAV".
            - "scanned_at" (datetime.datetime): The timestamp when the scan was executed.

    Raises:
        RuntimeError: If the ClamAV daemon is unreachable, prompting a fail-closed response.
    """
    # Fail-closed connection handling
    if config.CLAMAV_MOCK:
        # Mock Scan Implementation for testing/demo environments
        # Trigger infection detection if filename contains "malicious" or content matches EICAR test string
        filename = os.path.basename(file_path)
        is_malicious = "malicious" in filename.lower()
        
        # Check for EICAR test signature content
        if not is_malicious and os.path.exists(file_path):
            try:
                with open(file_path, "r", errors="ignore") as f:
                    content = f.read(500)
                    if "EICAR-STANDARD-ANTIVIRUS-TEST-FILE" in content:
                        is_malicious = True
            except Exception:
                pass
                
        if is_malicious:
            return {
                "clean": False,
                "signature_name": "Eicar-Test-Signature",
                "scan_engine": "ClamAV (Mocked)",
                "scanned_at": datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
            }
            
        return {
            "clean": True,
            "signature_name": None,
            "scan_engine": "ClamAV (Mocked)",
            "scanned_at": datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
        }

    try:
        # Connect to ClamAV daemon over TCP
        cd = clamd.ClamdNetworkSocket(host=config.CLAMAV_HOST, port=config.CLAMAV_PORT)
        cd.ping()
    except Exception as e:
        raise RuntimeError(f"ClamAV daemon at {config.CLAMAV_HOST}:{config.CLAMAV_PORT} is unreachable: {str(e)}")

    try:
        # Scan file using the daemon
        result = cd.scan(file_path)
        
        # If ClamAV finds malware, result contains dictionary in format:
        # { '/path/to/file': ('FOUND', 'MalwareName') }
        if result and file_path in result:
            status, signature = result[file_path]
            if status == "FOUND":
                return {
                    "clean": False,
                    "signature_name": signature,
                    "scan_engine": "ClamAV",
                    "scanned_at": datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
                }

        return {
            "clean": True,
            "signature_name": None,
            "scan_engine": "ClamAV",
            "scanned_at": datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
        }
    except Exception as e:
        raise RuntimeError(f"Error occurred during malware scan execution: {str(e)}")
