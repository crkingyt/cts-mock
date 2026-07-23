import React, { useState, useEffect } from "react";
import api from "./api";

const MfaSetup = ({ onBackToProfile }) => {
  const [loading, setLoading] = useState(false);
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const fetchMfaSetup = async () => {
    setLoading(true);
    setError("");
    setSuccess("");
    try {
      const res = await api.post("/auth/mfa/setup");
      setQrCode(res.data.qr_code);
      setSecret(res.data.secret);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load MFA setup parameters.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMfaSetup();
  }, []);

  const handleVerifySetup = async (e) => {
    e.preventDefault();
    if (code.length !== 6 || isNaN(code)) {
      setError("Please enter a valid 6-digit confirmation code.");
      return;
    }
    setError("");
    setSuccess("");
    setVerifying(true);
    try {
      await api.post("/auth/mfa/verify-setup", { code });
      setSuccess("Multi-Factor Authentication successfully enabled!");
      
      const userStr = localStorage.getItem("user");
      if (userStr) {
        const u = JSON.parse(userStr);
        u.mfa_enabled = true;
        localStorage.setItem("user", JSON.stringify(u));
      }
      
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "🔒",
          title: "MFA Enabled",
          description: "Multi-Factor Authentication successfully enabled on your account."
        }
      }));
      setTimeout(() => {
        if (onBackToProfile) {
          onBackToProfile();
        }
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.detail || "Invalid code. Please try again.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="mfa-setup-view fade-in">
      <div className="glass-card header-banner-card">
        <h2>Multi-Factor Authentication (MFA) Setup</h2>
        <p className="text-secondary">
          Enhance administrative security by configuring time-based one-time passwords (TOTP) for sign-in protection.
        </p>
      </div>

      <div className="dashboard-details" style={{ display: "flex", justifyContent: "center", marginTop: "1.5rem" }}>
        <div className="details-main" style={{ maxWidth: "600px", width: "100%" }}>
          <div className="glass-card">
            {error && <div className="alert-box alert-danger mb-4">{error}</div>}
            {success && <div className="alert-box alert-success mb-4">{success}</div>}

            {loading ? (
              <div className="text-center py-5">
                <span className="spinner"></span>
                <p className="mt-2 text-secondary">Generating secure cryptographic TOTP key...</p>
              </div>
            ) : (
              <div>
                <p style={{ fontSize: "0.95rem", lineHeight: "1.5", marginBottom: "1.5rem" }}>
                  To configure an authenticator app (e.g., Google Authenticator, Microsoft Authenticator, or Duo):
                </p>

                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1rem", marginBottom: "1.5rem" }}>
                  {qrCode && (
                    <img 
                      src={qrCode} 
                      alt="MFA QR Code" 
                      style={{ 
                        border: "8px solid white", 
                        borderRadius: "8px", 
                        boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                        maxWidth: "200px"
                      }} 
                    />
                  )}
                  {secret && (
                    <div style={{ textAlign: "center" }}>
                      <span className="text-secondary" style={{ fontSize: "0.8rem" }}>Secret Key (Manual Entry):</span>
                      <p className="font-mono text-cyan select-all" style={{ fontSize: "0.95rem", marginTop: "0.25rem", letterSpacing: "1.5px" }}>
                        {secret}
                      </p>
                    </div>
                  )}
                </div>

                <form onSubmit={handleVerifySetup} style={{ borderTop: "1px solid var(--border-color)", paddingTop: "1.5rem" }}>
                  <div className="form-group">
                    <label htmlFor="mfa-code" style={{ textTransform: "none", fontSize: "0.9rem" }}>
                      Enter 6-digit confirmation code from your app
                    </label>
                    <input
                      type="text"
                      id="mfa-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value.trim())}
                      placeholder="e.g. 123456"
                      maxLength={6}
                      style={{
                        textAlign: "center",
                        fontSize: "1.5rem",
                        letterSpacing: "4px",
                        fontFamily: "var(--font-mono)",
                        padding: "0.75rem",
                        backgroundColor: "var(--bg-card-subtle)",
                        marginTop: "0.5rem"
                      }}
                      required
                      disabled={verifying}
                    />
                  </div>

                  <div style={{ display: "flex", gap: "1rem", marginTop: "1.5rem" }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={onBackToProfile}
                      style={{ flex: 1 }}
                      disabled={verifying}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary glow-button"
                      style={{ flex: 1 }}
                      disabled={verifying || code.length !== 6}
                    >
                      {verifying ? "Verifying..." : "Confirm & Enable"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MfaSetup;
