import React, { useState } from "react";

const SystemSettings = () => {
  const [minKeySize, setMinKeySize] = useState("3072");
  const [verifyFallback, setVerifyFallback] = useState(true);
  const [dualApproval, setDualApproval] = useState(false);
  
  const [webhookUrl, setWebhookUrl] = useState("");
  const [notifySign, setNotifySign] = useState(true);
  const [notifyTampered, setNotifyTampered] = useState(true);
  const [notifyExpiry, setNotifyExpiry] = useState(true);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const handleSaveSettings = (e) => {
    e.preventDefault();
    setSuccess("");
    setError("");
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      setSuccess("Platform policy settings saved successfully.");
    }, 800);
  };

  const handleTestWebhook = () => {
    setSuccess("");
    setError("");
    setTesting(true);
    setTimeout(() => {
      setTesting(false);
      setSuccess("Test webhook notification successfully fired to channel.");
    }, 1000);
  };

  return (
    <div className="system-settings-view fade-in">
      {success && <div className="toast-alert alert-success">{success}</div>}
      {error && <div className="toast-alert alert-danger">{error}</div>}

      <form onSubmit={handleSaveSettings}>
        <div className="dashboard-details">
          
          {/* Left Column: Security Policies */}
          <div className="details-main">
            <div className="glass-card">
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "1.25rem" }}>
                Code Signing Security Policy
              </h3>
              
              {/* Minimum Key Size */}
              <div className="form-group">
                <label>Minimum Authorized Key Strength</label>
                <select value={minKeySize} onChange={(e) => setMinKeySize(e.target.value)}>
                  <option value="2048">RSA 2048-bit (Legacy compatibility)</option>
                  <option value="3072">RSA 3072-bit (NIST Recommended Standard)</option>
                  <option value="4096">RSA 4096-bit (Maximum security strength)</option>
                  <option value="ecc">ECC P-256 (Modern fast signing curve)</option>
                </select>
                <p className="text-secondary mt-1" style={{ fontSize: "0.78rem" }}>
                  Operations requesting signatures below this threshold will be blocked automatically.
                </p>
              </div>

              {/* Authenticode Fallback */}
              <div className="form-group" style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem", marginTop: "1.5rem" }}>
                <input
                  type="checkbox"
                  id="verifyFallback"
                  checked={verifyFallback}
                  onChange={(e) => setVerifyFallback(e.target.checked)}
                  style={{ width: "auto", marginTop: "0.25rem", cursor: "pointer" }}
                />
                <div>
                  <label htmlFor="verifyFallback" style={{ cursor: "pointer", textTransform: "none", fontSize: "0.88rem", fontWeight: 600, color: "var(--text-primary)" }}>
                    Fallback to Local Authenticode engines
                  </label>
                  <p className="text-secondary mt-1" style={{ fontSize: "0.78rem" }}>
                    Enable falling back to Windows `signtool.exe` or PowerShell signature lookup when the simulator tag is absent.
                  </p>
                </div>
              </div>

              {/* Dual Approval flag */}
              <div className="form-group" style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem", marginTop: "1.5rem" }}>
                <input
                  type="checkbox"
                  id="dualApproval"
                  checked={dualApproval}
                  onChange={(e) => setDualApproval(e.target.checked)}
                  style={{ width: "auto", marginTop: "0.25rem", cursor: "pointer" }}
                />
                <div>
                  <label htmlFor="dualApproval" style={{ cursor: "pointer", textTransform: "none", fontSize: "0.88rem", fontWeight: 600, color: "var(--text-primary)" }}>
                    Enforce Dual-Operator Release Approvals
                  </label>
                  <p className="text-secondary mt-1" style={{ fontSize: "0.78rem" }}>
                    Require a second admin/approver signature authorization before code-signing binaries are generated.
                  </p>
                </div>
              </div>
            </div>

            {/* Integration Webhooks */}
            <div className="glass-card">
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "1.25rem" }}>
                Notification & Integration Webhooks
              </h3>
              
              <div className="form-group">
                <label>Webhook URL Endpoint</label>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <input
                    type="text"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="table-filter-btn" onClick={handleTestWebhook} disabled={testing || !webhookUrl}>
                    {testing ? "Sending..." : "Test Link"}
                  </button>
                </div>
                <p className="text-secondary mt-1" style={{ fontSize: "0.78rem" }}>
                  Incoming webhooks payload fires JSON parameters to Slack/Microsoft Teams.
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Alert Triggers & Save */}
          <div className="details-sidebar">
            {/* Event subscription checklist */}
            <div className="glass-card">
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "1.25rem" }}>
                Webhook Event Subscriptions
              </h3>
              
              <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem" }}>
                  <input
                    type="checkbox"
                    id="notifySign"
                    checked={notifySign}
                    onChange={(e) => setNotifySign(e.target.checked)}
                    style={{ width: "auto", cursor: "pointer" }}
                  />
                  <div>
                    <label htmlFor="notifySign" style={{ textTransform: "none", fontSize: "0.85rem", cursor: "pointer", color: "var(--text-primary)" }}>
                      On File Successfully Signed
                    </label>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem" }}>
                  <input
                    type="checkbox"
                    id="notifyTampered"
                    checked={notifyTampered}
                    onChange={(e) => setNotifyTampered(e.target.checked)}
                    style={{ width: "auto", cursor: "pointer" }}
                  />
                  <div>
                    <label htmlFor="notifyTampered" style={{ textTransform: "none", fontSize: "0.85rem", cursor: "pointer", color: "var(--text-primary)" }}>
                      On Signature Verification Failure (Tampered)
                    </label>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem" }}>
                  <input
                    type="checkbox"
                    id="notifyExpiry"
                    checked={notifyExpiry}
                    onChange={(e) => setNotifyExpiry(e.target.checked)}
                    style={{ width: "auto", cursor: "pointer" }}
                  />
                  <div>
                    <label htmlFor="notifyExpiry" style={{ textTransform: "none", fontSize: "0.85rem", cursor: "pointer", color: "var(--text-primary)" }}>
                      On Certificate Expiry Threshold Alert
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="glass-card" style={{ padding: "1.25rem" }}>
              <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
                {saving ? "Saving Policy Changes..." : "Apply Configuration"}
              </button>
            </div>
          </div>

        </div>
      </form>
    </div>
  );
};

export default SystemSettings;
