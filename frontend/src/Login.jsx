import React, { useState } from "react";
import api from "./api";

const Login = ({ onLoginSuccess, navigateToSignUp, onMfaRequired }) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaPendingToken, setMfaPendingToken] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [successDetails, setSuccessDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (mfaRequired) {
        const response = await api.post("/auth/mfa/login-verify", {
          mfa_pending_token: mfaPendingToken,
          code: mfaCode,
        });

        const { access_token, role, username: resUser, email_verified } = response.data;
        localStorage.setItem("token", access_token);
        localStorage.setItem("user", JSON.stringify({ username: resUser, role, email_verified }));
        
        setSuccessDetails({ username: resUser, role });
        setTimeout(() => {
          onLoginSuccess();
        }, 2500);
      } else {
        const formData = new FormData();
        formData.append("username", username);
        formData.append("password", password);

        const response = await api.post("/login", formData, {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        });

        const { access_token, role, username: resUser, mfa_required, mfa_pending_token, email_verified } = response.data;
        
        if (mfa_required) {
          if (onMfaRequired) {
            onMfaRequired({ mfa_pending_token, username: resUser, role });
          } else {
            setMfaRequired(true);
            setMfaPendingToken(mfa_pending_token);
          }
        } else {
          localStorage.setItem("token", access_token);
          localStorage.setItem("user", JSON.stringify({ username: resUser, role, email_verified }));
          setSuccessDetails({ username: resUser, role });
          setTimeout(() => {
            onLoginSuccess();
          }, 2500);
        }
      }
    } catch (err) {
      if (err.response && err.response.data) {
        setError(err.response.data.detail || "Authentication failed.");
      } else {
        setError("Network error. Make sure the backend is running.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (successDetails) {
    return (
      <div className="auth-container fade-in">
        <div className="auth-card glass-card text-center success-card" style={{ padding: "3rem 2rem" }}>
          <div style={{ fontSize: "3rem", marginBottom: "1rem", animation: "bounce 1s infinite" }}>✅</div>
          <h2 style={{ fontSize: "1.75rem", fontWeight: 700, color: "#fff", marginBottom: "0.5rem" }}>Login Successful</h2>
          <p className="text-secondary" style={{ fontSize: "1.1rem", marginBottom: "1.5rem" }}>
            Welcome back, <br />
            <strong style={{ color: "#38bdf8", fontSize: "1.3rem" }}>{successDetails.username}</strong>
          </p>
          <div className="role-success-badge" style={{
            display: "inline-block",
            padding: "0.5rem 1.25rem",
            borderRadius: "50px",
            fontSize: "0.95rem",
            fontWeight: 700,
            background: successDetails.role === "Admin" ? "rgba(56, 189, 248, 0.15)" :
                        successDetails.role === "Signer" ? "rgba(34, 197, 94, 0.15)" :
                        successDetails.role === "Approver" ? "rgba(249, 115, 22, 0.15)" :
                        "rgba(148, 163, 184, 0.15)",
            color: successDetails.role === "Admin" ? "#38bdf8" :
                   successDetails.role === "Signer" ? "#22c55e" :
                   successDetails.role === "Approver" ? "#f97316" :
                   "#94a3b8",
            border: `1px solid ${
              successDetails.role === "Admin" ? "rgba(56, 189, 248, 0.3)" :
              successDetails.role === "Signer" ? "rgba(34, 197, 94, 0.3)" :
              successDetails.role === "Approver" ? "rgba(249, 115, 22, 0.3)" :
              "rgba(148, 163, 184, 0.3)"
            }`
          }}>
            Role: {successDetails.role === "Admin" ? "Administrator" : successDetails.role}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container fade-in">
      <div className="auth-card glass-card">
        <div className="auth-header">
          <div className="logo-glow">🛡️</div>
          <h2>{mfaRequired ? "MFA Verification" : "Sign In"}</h2>
          <p className="text-secondary">Governed Code-Signing Platform</p>
        </div>
        
        {error && <div className="alert-box alert-danger">{error}</div>}

        <form onSubmit={handleSubmit} className="auth-form">
          {!mfaRequired ? (
            <>
              <div className="form-group">
                <label htmlFor="username">Username</label>
                <input
                  type="text"
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. admin, signer, viewer"
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <input
                  type="password"
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  disabled={loading}
                />
              </div>
            </>
          ) : (
            <div className="form-group">
              <label htmlFor="mfaCode">6-Digit Authenticator Code</label>
              <input
                type="text"
                id="mfaCode"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.trim())}
                placeholder="e.g. 123456"
                maxLength={6}
                style={{
                  textAlign: "center",
                  fontSize: "1.5rem",
                  letterSpacing: "4px",
                  fontFamily: "var(--font-mono)",
                  padding: "0.5rem",
                  backgroundColor: "var(--bg-card-subtle)"
                }}
                required
                disabled={loading}
              />
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block glow-button" disabled={loading}>
            {loading ? <span className="spinner"></span> : mfaRequired ? "Verify Code" : "Authenticate"}
          </button>
        </form>

        <div className="auth-footer text-center">
          <p className="text-secondary">
            {mfaRequired ? (
              <button className="btn-link" onClick={() => setMfaRequired(false)} disabled={loading}>
                Back to credentials
              </button>
            ) : (
              <>
                Don't have an account?{" "}
                <button className="btn-link" onClick={navigateToSignUp} disabled={loading}>
                  Sign Up
                </button>
              </>
            )}
          </p>
        </div>

        <div className="demo-credentials glass-card-subtle">
          <h4>💡 Demo Accounts (Password: [name]123)</h4>
          <ul>
            <li><strong>admin</strong> (Role: Admin) - Manage systems & certs</li>
            <li><strong>signer</strong> (Role: Signer) - Can sign binary assets</li>
            <li><strong>approver</strong> (Role: Approver) - Inspect activity & details</li>
            <li><strong>viewer</strong> (Role: Viewer) - Dashboard read-only</li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default Login;
