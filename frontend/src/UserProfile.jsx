import React, { useState, useEffect } from "react";
import api from "./api";
import MfaSetup from "./MfaSetup";

const UserProfile = ({ setActivePage }) => {
  const [user, setUser] = useState(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showMfaSetup, setShowMfaSetup] = useState(false);

  const fetchUserProfile = async () => {
    try {
      const res = await api.get("/users/me");
      setUser(res.data);
    } catch {
      // Fallback to local storage if API fails
      const userStr = localStorage.getItem("user");
      if (userStr) {
        setUser(JSON.parse(userStr));
      }
    }
  };

  useEffect(() => {
    fetchUserProfile();
  }, []);

  const handleCopy = () => {
    if (user?.api_key) {
      navigator.clipboard.writeText(user.api_key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const permissions = {
    Admin: ["Sign Binaries", "Verify Signatures", "Generate/Renew Certificates", "Access Audit Ledger", "Manage Team Roles", "Configure Policy Settings"],
    Signer: ["Sign Binaries", "Verify Signatures", "View Cert Status", "View Personal Audit Logs"],
    Approver: ["Verify Signatures", "Approve Key Generation", "Access Audit Ledger"],
    Viewer: ["Verify Signatures", "View Dashboard Metrics", "View Cert Status"]
  };

  const mockLogins = [
    { time: "Today, 07:54 AM", ip: "192.168.1.10", device: "Chrome 125 (Windows 11)", status: "Success" },
    { time: "Yesterday, 09:12 AM", ip: "192.168.1.10", device: "Chrome 125 (Windows 11)", status: "Success" },
    { time: "04 Jul 2026, 02:45 PM", ip: "192.168.1.15", device: "Safari / iPhone 15", status: "Success" },
    { time: "30 Jun 2026, 11:15 AM", ip: "192.168.1.10", device: "Edge 124 (Windows 11)", status: "Success" }
  ];

  if (!user) return null;

  if (showMfaSetup) {
    return <MfaSetup onBackToProfile={() => { setShowMfaSetup(false); fetchUserProfile(); }} />;
  }

  const displayName = user.username === "admin" ? "Ram Sharma" : user.username;
  const userPermissions = permissions[user.role] || permissions.Viewer;

  return (
    <div className="user-profile-view fade-in">
      <div className="dashboard-details" style={{ gridTemplateColumns: "1.2fr 1fr" }}>
        
        {/* Left Column: Account Details & Permissions */}
        <div className="details-main">
          {/* Profile Overview Card */}
          <div className="glass-card">
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "1.25rem" }}>Profile Information</h3>
            <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", marginBottom: "1.5rem" }}>
              <div className="user-avatar" style={{ width: "64px", height: "64px", fontSize: "1.5rem", color: "#fff" }}>
                {user.username.substring(0, 2).toUpperCase()}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "1.15rem", fontWeight: 700 }}>{displayName}</span>
                <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.15rem" }}>{user.email}</span>
                <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                  <span className="sidebar-cert-badge" style={{ background: "var(--color-blue-light)", color: "var(--color-blue)", borderColor: "rgba(24,144,255,0.2)" }}>
                    {user.role}
                  </span>
                  <span className="sidebar-cert-badge" style={{ background: "var(--color-green-light)", color: "var(--color-green)", borderColor: "rgba(82,196,26,0.2)" }}>
                    Active
                  </span>
                </div>
              </div>
            </div>

            {/* API Credentials */}
            <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "1.25rem" }}>
              <h4 style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--text-primary)", marginBottom: "0.5rem" }}>
                API Access Token
              </h4>
              <p className="text-secondary mb-3" style={{ fontSize: "0.78rem" }}>
                Authenticate CI/CD pipelines, PowerShell scripts, and command-line sign tools.
              </p>
              
              {user.api_key ? (
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={user.api_key}
                    readOnly
                    className="table-search-input"
                    style={{
                      flex: 1,
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.85rem",
                      padding: "0.5rem 0.75rem",
                      backgroundColor: "var(--bg-card-subtle)"
                    }}
                  />
                  <button className="table-filter-btn" onClick={() => setShowApiKey(!showApiKey)}>
                    {showApiKey ? "Hide" : "Show"}
                  </button>
                  <button className="table-export-btn" onClick={handleCopy}>
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              ) : (
                <div className="text-muted" style={{ fontSize: "0.85rem" }}>No active API keys found.</div>
              )}
            </div>

            {/* MFA (TOTP) Security Settings for Admins */}
            {user.role === "Admin" && (
              <div style={{ borderTop: "1px solid var(--border-color)", paddingTop: "1.25rem", marginTop: "1.25rem" }}>
                <h4 style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--text-primary)", marginBottom: "0.5rem" }}>
                  MFA Status
                </h4>
                <p className="text-secondary mb-3" style={{ fontSize: "0.78rem" }}>
                  Require a secondary one-time verification code when signing in to secure your administrator privileges.
                </p>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className={`status-pill ${user.mfa_enabled ? "status-success" : "status-warning"}`}>
                    {user.mfa_enabled ? "Enabled" : "Disabled"}
                  </span>
                  <button className="table-filter-btn" onClick={() => {
                    if (setActivePage) {
                      setActivePage("mfa");
                    } else {
                      setShowMfaSetup(true);
                    }
                  }}>
                    Configure MFA
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Access Scope / Permissions List */}
          <div className="glass-card">
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.75rem" }}>Authorized Operation Scope</h3>
            <p className="text-secondary mb-3" style={{ fontSize: "0.85rem" }}>
              The following actions are authorized under your assigned role capability set.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              {userPermissions.map((perm, index) => (
                <div key={index} style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.88rem" }}>
                  <span style={{ color: "var(--color-green)", fontWeight: 700 }}>✓</span>
                  <span>{perm}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Security Audits / Login History */}
        <div className="details-sidebar">
          <div className="glass-card" style={{ display: "flex", flexDirection: "column", height: "100%" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.5rem" }}>Security Login History</h3>
            <p className="text-secondary mb-3" style={{ fontSize: "0.82rem" }}>
              Recent authenticated portal access logs.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {mockLogins.map((log, index) => (
                <div key={index} style={{ borderBottom: "1px solid var(--border-color)", paddingBottom: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 600 }}>
                    <span>{log.time}</span>
                    <span className="status-pill status-success" style={{ fontSize: "0.68rem", padding: "0.1rem 0.4rem" }}>
                      {log.status}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
                    <span>{log.device}</span>
                    <span className="font-mono">{log.ip}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default UserProfile;
