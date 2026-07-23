import React, { useState } from "react";
import api from "./api";

const MfaLoginVerify = ({ mfaPendingInfo, onLoginSuccess, onCancel }) => {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [successDetails, setSuccessDetails] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (code.length !== 6 || isNaN(code)) {
      setError("Please enter a valid 6-digit confirmation code.");
      return;
    }
    setError("");
    setLoading(true);

    try {
      const response = await api.post("/auth/mfa/login-verify", {
        mfa_pending_token: mfaPendingInfo.mfa_pending_token,
        code: code,
      });

      const { access_token, role, username, email_verified } = response.data;
      localStorage.setItem("token", access_token);
      localStorage.setItem("user", JSON.stringify({ username, role, email_verified }));
      
      setSuccessDetails({ username, role });
      setTimeout(() => {
        onLoginSuccess();
      }, 2500);
    } catch (err) {
      setError(err.response?.data?.detail || "MFA verification failed. Please try again.");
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
          <h2>MFA Verification</h2>
          <p className="text-secondary">Governed Code-Signing Platform</p>
        </div>

        {error && <div className="alert-box alert-danger mt-3">{error}</div>}

        <form onSubmit={handleSubmit} className="auth-form mt-4">
          <div className="form-group">
            <label htmlFor="mfaCode">6-Digit Authenticator Code</label>
            <input
              type="text"
              id="mfaCode"
              value={code}
              onChange={(e) => setCode(e.target.value.trim())}
              placeholder="e.g. 123456"
              maxLength={6}
              style={{
                textAlign: "center",
                fontSize: "1.5rem",
                letterSpacing: "4px",
                fontFamily: "var(--font-mono)",
                padding: "0.5rem",
                backgroundColor: "var(--bg-card-subtle)",
                marginTop: "0.5rem"
              }}
              required
              disabled={loading}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block glow-button mt-4" disabled={loading}>
            {loading ? <span className="spinner"></span> : "Verify Code"}
          </button>
        </form>

        <div className="auth-footer text-center mt-4">
          <button className="btn-link" onClick={onCancel} disabled={loading}>
            Back to credentials
          </button>
        </div>
      </div>
    </div>
  );
};

export default MfaLoginVerify;
