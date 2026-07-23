import unittest
import os
import shutil
import tempfile
from pathlib import Path
from fastapi.testclient import TestClient

# Set up test database environment before importing the app
os.environ["DATABASE_URL"] = "sqlite:///./test_signing.db"

# Import fastapi app
from backend.main import app
from backend.database import engine, Base

class CodeSigningPlatformTests(unittest.TestCase):
    
    @classmethod
    def setUpClass(cls):
        # Bind metadata and recreate clean tables for test database
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        cls.client_ctx = TestClient(app)
        cls.client = cls.client_ctx.__enter__()
        
        # Test accounts payloads
        cls.admin_payload = {
            "username": "test_admin",
            "email": "admin@test.com",
            "password": "adminpassword",
            "role": "Admin"
        }
        cls.signer_payload = {
            "username": "test_signer",
            "email": "signer@test.com",
            "password": "signerpassword",
            "role": "Signer"
        }
        cls.viewer_payload = {
            "username": "test_viewer",
            "email": "viewer@test.com",
            "password": "viewerpassword",
            "role": "Viewer"
        }

    @classmethod
    def tearDownClass(cls):
        # Exit client context to trigger shutdown cleanups
        try:
            cls.client_ctx.__exit__(None, None, None)
        except Exception:
            pass
            
        # Cleanup test DB file
        Base.metadata.drop_all(bind=engine)
        if os.path.exists("test_signing.db"):
            try:
                os.remove("test_signing.db")
            except Exception:
                pass
        # Cleanup any generated test certs in test execution
        if os.path.exists("test_signing.db-journal"):
            try:
                os.remove("test_signing.db-journal")
            except Exception:
                pass

    def test_01_user_signup_and_login(self):
        # 1. Register test accounts
        for payload in [self.admin_payload, self.signer_payload, self.viewer_payload]:
            response = self.client.post("/signup", json=payload)
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertEqual(data["username"], payload["username"])
            self.assertEqual(data["role"], payload["role"])
            self.assertIsNotNone(data["api_key"])
            
        # 2. Login as Admin
        response = self.client.post("/login", data={
            "username": self.admin_payload["username"],
            "password": self.admin_payload["password"]
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("access_token", data)
        self.assertEqual(data["role"], "Admin")
        
        # Save token for downstream tests
        self.__class__.admin_token = data["access_token"]
        
        # 3. Login as Viewer
        response = self.client.post("/login", data={
            "username": self.viewer_payload["username"],
            "password": self.viewer_payload["password"]
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.__class__.viewer_token = data["access_token"]
        
        # 4. Login as Signer
        response = self.client.post("/login", data={
            "username": self.signer_payload["username"],
            "password": self.signer_payload["password"]
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.__class__.signer_token = data["access_token"]

    def test_02_cert_info_retrieval(self):
        # Fetch active certificate info (available to any auth user)
        headers = {"Authorization": f"Bearer {self.viewer_token}"}
        response = self.client.get("/certs/info", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("status", data)
        self.assertIn("issuer", data)
        self.assertIn("thumbprint", data)

    def test_03_role_guard_enforcement(self):
        # Viewer tries to access Cert Renewal (Admin-only) -> HTTP 403 Forbidden
        headers = {"Authorization": f"Bearer {self.viewer_token}"}
        response = self.client.post("/certs/renew", headers=headers)
        self.assertEqual(response.status_code, 403)
        
        # Viewer tries to access file signing (Signer/Admin only) -> HTTP 403
        dummy_file = ("dummy.exe", b"binarydata", "application/octet-stream")
        response = self.client.post(
            "/sign", 
            files={"file": dummy_file}, 
            headers=headers
        )
        self.assertEqual(response.status_code, 403)

    def test_04_cert_renewal_by_admin(self):
        # Admin triggers certificate renewal -> HTTP 200 Success
        headers = {"Authorization": f"Bearer {self.admin_token}"}
        response = self.client.post("/certs/renew", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "success")
        self.assertIn("cert", data)
        self.assertIn("thumbprint", data["cert"])

    def test_05_portal_signing_and_verification(self):
        # Signer signs a PowerShell script
        headers = {"Authorization": f"Bearer {self.signer_token}"}
        script_content = b"Write-Host 'Hello World'"
        script_file = ("script.ps1", script_content, "text/plain")
        
        response = self.client.post(
            "/sign",
            files={"file": script_file},
            headers=headers
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("X-File-Hash-Before", response.headers)
        self.assertIn("X-File-Hash-After", response.headers)
        
        # Store signed content
        signed_script = response.content
        
        # Verify the signed script -> Verified: True
        verify_response = self.client.post(
            "/verify",
            files={"file": ("script.ps1", signed_script, "text/plain")},
            headers={"Authorization": f"Bearer {self.viewer_token}"}
        )
        self.assertEqual(verify_response.status_code, 200)
        verify_data = verify_response.json()
        self.assertTrue(verify_data["verified"])
        self.assertEqual(verify_data["result"], "success")

        # Tamper with the signed script (add extra bytes) and verify again -> Verified: False
        tampered_script = signed_script + b"\n# Tampering attempt"
        tampered_response = self.client.post(
            "/verify",
            files={"file": ("script.ps1", tampered_script, "text/plain")},
            headers={"Authorization": f"Bearer {self.viewer_token}"}
        )
        self.assertEqual(tampered_response.status_code, 200)
        tampered_data = tampered_response.json()
        self.assertFalse(tampered_data["verified"])
        self.assertEqual(tampered_data["result"], "tampered")
        self.assertIn("Simulated signature hash mismatch", tampered_data["reason"])

    def test_06_external_cicd_signing(self):
        # Fetch external API key for Signer user
        db_user_response = self.client.get(
            "/users/me", 
            headers={"Authorization": f"Bearer {self.signer_token}"}
        )
        api_key = db_user_response.json()["api_key"]
        self.assertIsNotNone(api_key)
        
        # Call CI/CD sign endpoint using API Key header
        script_content = b"Write-Host 'CI/CD Automated Script'"
        response = self.client.post(
            "/api/v1/sign",
            files={"file": ("pipeline.ps1", script_content, "text/plain")},
            headers={"X-API-Key": api_key}
        )
        
        self.assertEqual(response.status_code, 200)
        self.assertIn("X-File-Hash-Before", response.headers)
        self.assertIn("X-File-Hash-After", response.headers)
        self.assertEqual(response.headers["X-Signing-Result"], "success")

    def test_07_analytics_and_audit_history(self):
        headers = {"Authorization": f"Bearer {self.viewer_token}"}
        
        # 1. Fetch summary counters
        response = self.client.get("/analytics/summary", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("counters", data)
        self.assertGreater(data["counters"]["total_signed"], 0)
        self.assertGreater(data["counters"]["total_verified"], 0)
        self.assertEqual(data["counters"]["total_tampered"], 1) # Checked in test_05
        
        # 2. Fetch audit ledger logs
        response = self.client.get("/audit/history", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("records", data)
        self.assertGreater(data["total"], 0)

    def test_08_mfa_flow(self):
        import pyotp
        # 1. Setup MFA (Admin)
        headers = {"Authorization": f"Bearer {self.admin_token}"}
        response = self.client.post("/auth/mfa/setup", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("secret", data)
        self.assertIn("qr_code", data)
        self.assertIn("provisioning_uri", data)
        secret = data["secret"]
        
        # 2. Verify setup with incorrect code
        response = self.client.post(
            "/auth/mfa/verify-setup",
            json={"code": "000000"},
            headers=headers
        )
        self.assertEqual(response.status_code, 400)
        
        # 3. Verify setup with correct code
        totp = pyotp.TOTP(secret)
        code = totp.now()
        response = self.client.post(
            "/auth/mfa/verify-setup",
            json={"code": code},
            headers=headers
        )
        self.assertEqual(response.status_code, 200)
        
        # 4. Login now requires MFA
        response = self.client.post("/login", data={
            "username": self.admin_payload["username"],
            "password": self.admin_payload["password"]
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data.get("mfa_required"))
        mfa_pending_token = data["mfa_pending_token"]
        
        # 5. Verify login OTP with correct code
        code = totp.now()
        response = self.client.post("/auth/mfa/login-verify", json={
            "mfa_pending_token": mfa_pending_token,
            "code": code
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("access_token", data)
        self.assertEqual(data["username"], self.admin_payload["username"])

    def test_09_dual_admin_cert_approval_flow(self):
        # We need another admin to test dual control. Let's register admin B.
        admin_b_payload = {
            "username": "admin_b",
            "email": "admin_b@test.com",
            "password": "adminbpassword",
            "role": "Admin"
        }
        res = self.client.post("/signup", json=admin_b_payload)
        self.assertEqual(res.status_code, 200)
        
        res = self.client.post("/login", data={
            "username": admin_b_payload["username"],
            "password": admin_b_payload["password"]
        })
        admin_b_token = res.json()["access_token"]
        
        # 1. Block direct file upload renewal in /certs/renew
        headers = {"Authorization": f"Bearer {self.admin_token}"}
        dummy_pfx = ("test_cert.pfx", b"dummy certificate content", "application/octet-stream")
        response = self.client.post(
            "/certs/renew",
            files={"file": dummy_pfx},
            headers=headers
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Direct certificate file upload is disabled", response.json()["detail"])
        
        # 2. Try upload renewal request with invalid file format or corrupted file
        response = self.client.post(
            "/certs/renew/request",
            files={"file": ("invalid_format.txt", b"not a pfx", "text/plain")},
            headers=headers
        )
        self.assertEqual(response.status_code, 400)
        
        response = self.client.post(
            "/certs/renew/request",
            files={"file": ("corrupt.pfx", b"corrupted pfx data", "application/octet-stream")},
            headers=headers
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Invalid PFX certificate", response.json()["detail"])
        
        # 3. Create a valid PFX to test request and approval
        from backend.certs import generate_self_signed_pfx
        import config
        temp_pfx_path = "test_temp_cert.pfx"
        generate_self_signed_pfx(temp_pfx_path, config.PFX_PASSWORD)
        
        with open(temp_pfx_path, "rb") as f:
            valid_pfx_bytes = f.read()
        if os.path.exists(temp_pfx_path):
            os.remove(temp_pfx_path)
        
        # Request renewal with valid PFX
        response = self.client.post(
            "/certs/renew/request",
            files={"file": ("valid.pfx", valid_pfx_bytes, "application/octet-stream")},
            headers=headers
        )
        self.assertEqual(response.status_code, 200)
        req_id = response.json()["request_id"]
        
        # 4. Requester Admin A tries to approve own request -> HTTP 403 Forbidden
        response = self.client.post(f"/certs/renew/{req_id}/approve", headers=headers)
        self.assertEqual(response.status_code, 403)
        
        # 5. Admin B approves request -> HTTP 200 Success
        headers_b = {"Authorization": f"Bearer {admin_b_token}"}
        response = self.client.post(f"/certs/renew/{req_id}/approve", headers=headers_b)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "success")

    def test_10_audit_integrity_verification(self):
        # 1. Verify integrity is currently PASSED
        headers = {"Authorization": f"Bearer {self.admin_token}"}
        response = self.client.get("/audit/verify-integrity", headers=headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["integrity"], "PASSED")
        self.assertEqual(data["valid"], True)
        self.assertEqual(len(data["corrupted_row_ids"]), 0)
        
        # 2. Tamper with a row in the database
        from backend.database import SessionLocal
        from backend.models import AuditLog
        session = SessionLocal()
        try:
            first_log = session.query(AuditLog).first()
            if first_log:
                tampered_id = first_log.id
                first_log.filename = "tampered_filename.exe"
                session.commit()
                
                # 3. Call verify-integrity and check it fails
                response = self.client.get("/audit/verify-integrity", headers=headers)
                self.assertEqual(response.status_code, 200)
                data = response.json()
                self.assertEqual(data["integrity"], "FAILED")
                self.assertEqual(data["valid"], False)
                self.assertIn(tampered_id, data["corrupted_row_ids"])
        finally:
            session.close()

    def test_11_malware_pre_signing_scan(self):
        import config
        headers = {"Authorization": f"Bearer {self.signer_token}"}

        # 1. Test clean sign
        clean_file = ("clean.exe", b"MZ...", "application/octet-stream")
        response = self.client.post(
            "/sign",
            files={"file": clean_file},
            headers=headers
        )
        self.assertEqual(response.status_code, 200)

        # 2. Test malware detected (triggers scan_blocked)
        malicious_file = ("malicious.exe", b"MZ...", "application/octet-stream")
        response = self.client.post(
            "/sign",
            files={"file": malicious_file},
            headers=headers
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("failed malware scan", response.json()["detail"])

        # Check database for scan_blocked entry
        from backend.database import SessionLocal
        from backend.models import AuditLog
        session = SessionLocal()
        try:
            blocked_log = session.query(AuditLog).filter(
                AuditLog.action == "scan_blocked",
                AuditLog.scan_result == "malware_detected"
            ).first()
            self.assertIsNotNone(blocked_log)
            self.assertEqual(blocked_log.filename, "malicious.exe")
            self.assertEqual(blocked_log.scan_signature_name, "Eicar-Test-Signature")
        finally:
            session.close()

        # 3. Test ClamAV offline (fail-closed check)
        original_mock = config.CLAMAV_MOCK
        config.CLAMAV_MOCK = False
        config.CLAMAV_PORT = 9999  # invalid port to force connection failure
        try:
            response = self.client.post(
                "/sign",
                files={"file": ("another_clean.exe", b"MZ...", "application/octet-stream")},
                headers=headers
            )
            self.assertEqual(response.status_code, 503)
            self.assertIn("Malware scan service unavailable", response.json()["detail"])
        finally:
            config.CLAMAV_MOCK = original_mock
            config.CLAMAV_PORT = 3310

if __name__ == "__main__":
    unittest.main()

