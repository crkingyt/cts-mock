# Governed Code-Signing Platform

An enterprise-grade code-signing governance platform enabling secure cryptographic asset signing, file integrity checks, certificate expiry monitoring, role-based dashboard views, and CI/CD pipelines integration.

---

## 1. Simplified Architecture

The platform separates user interface logic, database audit logs, system command execution, and cryptographic assets.

```mermaid
graph TD
    Client[React Frontend Web App] <-->|JSON / JWT Auth| FastAPI[FastAPI Backend Engine]
    Pipeline[CI/CD Runners] -->|File Upload + API Key| FastAPI
    FastAPI <-->|SQL Sessions| DB[(Database: SQLite / PostgreSQL)]
    
    subgraph Cryptographic Core
        FastAPI -->|Subprocess Sign/Verify| SignTool[Windows SignTool.exe]
        FastAPI -->|Subprocess Script Sign| PS[PowerShell Authenticode]
        FastAPI -->|Read Metadata| PFX[(certs/active_cert.pfx)]
        SignTool <-->|Timestamp Request| TSA[DigiCert TSA Timestamp Server]
    end
    
    FastAPI -->|Trigger Warnings| Alerts[In-Memory Security Alerts]
```

### Key Security Isolations
1. **Private Key Protection**: The private key (`certs/active_cert.pfx`) resides strictly in server-side storage and is never sent to the client browser.
2. **Double Hashing Audit**: We record `hash_before` and `hash_after` in the database to trace structural changes resulting from signature injections.
3. **Database Independence**: Security and audit logs are recorded in PostgreSQL (with SQLite development fallback) to prevent concurrent locking, while keeping certificate secrets isolated from the DB tables.
4. **Automated Timestamping (TSA)**: Digital signatures embed RFC 3161 timestamps, keeping binary files valid even after the certificate expires.

---

## 2. File Structure

```
code-signing-platform/
├── requirements.txt         # Backend Python packages
├── config.py                 # Central configurations
├── test_app.py               # Integration test suite
├── README.md                 # Project handbook
├── backend/                  # FastAPI Application
│   ├── main.py               # Main entry, routers, scheduler
│   ├── auth.py               # Auth helper (JWT, bcrypt, RBAC)
│   ├── signing.py            # signtool / PowerShell executor
│   ├── certs.py              # PFX parser & ECC P-256 builder
│   ├── notifications.py      # Alerts warning logs aggregator
│   ├── audit.py              # Audit logger DB transactions
│   ├── analytics.py          # Dashboard aggregators
│   ├── api_external.py       # CI/CD programmatic endpoint
│   ├── models.py             # ORM models (SQLAlchemy)
│   └── database.py           # DB connection sessions
├── frontend/                 # React Web Application
│   ├── src/
│   │   ├── App.jsx           # Root layout & page router
│   │   ├── Login.jsx         # Access portal
│   │   ├── SignUp.jsx        # Registry interface
│   │   ├── Dashboard.jsx     # Glowing metrics, cert charts, alerts
│   │   ├── UploadSign.jsx    # Drag-drop binary signing console
│   │   ├── Verify.jsx        # Integrity verifier status panels
│   │   ├── AuditLog.jsx      # Audit history grid
│   │   ├── CertManagement.jsx# Keys & role management portal
│   │   ├── RoleGuard.jsx     # Route protection wrapper
│   │   ├── api.js            # Axios client with JWT interceptor
│   │   └── index.css         # Custom premium CSS theme styles
│   └── index.html            # Entry layout with metadata description
├── certs/                    # Private server-side key directory
└── docs/
    └── ci_cd_integration.md  # CI/CD integration instructions
```

---

## 3. Quickstart Guide

### Step A: Backend Setup
1. Create a Python virtual environment and activate it:
   ```bash
   python -m venv venv
   .\venv\Scripts\activate
   ```
2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Run uvicorn server:
   ```bash
   uvicorn backend.main:app --reload --port 8000
   ```
   *Note: On startup, the server automatically generates a secure self-signed P-256 ECC certificate (`certs/active_cert.pfx`) and seeds standard demo credentials if not already present.*

### Step B: Frontend Setup
1. Navigate to the `frontend/` directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Launch development server:
   ```bash
   npm run dev
   ```
4. Access the web app in your browser at `http://localhost:5173`.

---

## 4. Default Demo Accounts
All seeded accounts use password format `[username]123`:

| Username | Role | Capability |
| :--- | :--- | :--- |
| `admin` | Admin | Full dashboard control, users management, cert upload & generation |
| `signer` | Signer | Access signing upload page, verify binaries, audit dashboard views |
| `approver` | Approver | Read-only access to dashboard and logs (cannot sign/renew) |
| `viewer` | Viewer | Standard read-only viewer profile |

---

## 5. Verification Suite

Run the full automated integration test suite to verify endpoints, tokens, database schema constraints, and mock signs:
```bash
python -m unittest test_app.py
```

---

## 6. Pre-signing Malware Scanning (ClamAV)

This platform integrates a mandatory pre-signing malware scan using ClamAV (`clamd`) before any file is signed. This ensures the platform never issues a valid cryptographic signature for infected binaries.

### Prerequisites & Setup

To run the platform with malware scanning, the host must have a running instance of the ClamAV daemon (`clamd`) listening on a TCP socket.

#### Linux Setup (Debian/Ubuntu):
1. Install the ClamAV scanner and daemon:
   ```bash
   sudo apt update
   sudo apt install clamav clamav-daemon
   ```
2. Update the virus definitions database:
   ```bash
   sudo freshclam
   ```
3. Start the ClamAV daemon service:
   ```bash
   sudo systemctl start clamav-daemon
   sudo systemctl enable clamav-daemon
   ```

#### Windows Setup:
1. Download and install ClamAV for Windows from the official website.
2. Configure `clamd.conf` to enable TCP sockets by adding:
   ```text
   TCPSocket 3310
   TCPAddr 127.0.0.1
   ```
3. Start the ClamAV Service (`clamd`).

### Configuration (`config.py`)

- `CLAMAV_HOST`: The host name or IP address where the ClamAV daemon is running (default: `localhost`).
- `CLAMAV_PORT`: The TCP socket port number (default: `3310`).
- `CLAMAV_MOCK`: Set to `True` for local demo setups without a running ClamAV daemon. In test environments, this is automatically toggled to `True` to allow mock scans (e.g. clean/infected test outcomes) without local clamd instances.

