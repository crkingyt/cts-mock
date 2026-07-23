import React, { useState, useEffect } from "react";
import api from "./api";
import RoleGuard from "./RoleGuard";

const CertManagement = () => {
  const [activeCert, setActiveCert] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [renewing, setRenewing] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [actionError, setActionError] = useState("");

  const fetchCertData = async () => {
    try {
      const [infoRes, historyRes] = await Promise.all([
        api.get("/certs/info"),
        api.get("/certs/history"),
      ]);
      setActiveCert(infoRes.data);
      setHistory(historyRes.data);
      setError("");

      const userStr = localStorage.getItem("user");
      const user = userStr ? JSON.parse(userStr) : null;
      setCurrentUser(user);
      if (user && user.role === "Admin") {
        const pendingRes = await api.get("/certs/renew/pending");
        setPendingRequests(pendingRes.data);
      }
    } catch {
      setError("Failed to fetch certificate status.");
    }
  };

  const initData = async () => {
    setLoading(true);
    await fetchCertData();
    setLoading(false);
  };

  useEffect(() => {
    initData();
  }, []);

  const handleAutoRenew = async () => {
    setError("");
    setSuccess("");
    setRenewing(true);
    try {
      const response = await api.post("/certs/renew");
      setSuccess(`Certificate renewed successfully! New Thumbprint: ${response.data.cert.thumbprint.substring(0, 16)}...`);
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "✅",
          title: "Certificate Renewed Successfully",
          description: "Automatic certificate renewal completed."
        }
      }));
      await fetchCertData();
    } catch (err) {
      setError(err.response?.data?.detail || "Automatic renewal failed.");
    } finally {
      setRenewing(false);
    }
  };

  const handleApprove = async (requestId) => {
    setActionError("");
    setSuccess("");
    try {
      await api.post(`/certs/renew/${requestId}/approve`);
      setSuccess("Certificate renewal request approved and activated successfully!");
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "✅",
          title: "Certificate Renewal Approved",
          description: `Certificate renewal request #${requestId} was approved and activated.`
        }
      }));
      await fetchCertData();
    } catch (err) {
      setActionError(err.response?.data?.detail || "Approval failed.");
    }
  };

  const handleReject = async (requestId) => {
    setActionError("");
    setSuccess("");
    try {
      await api.post(`/certs/renew/${requestId}/reject`);
      setSuccess("Certificate renewal request rejected.");
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "❌",
          title: "Certificate Renewal Rejected",
          description: `Certificate renewal request #${requestId} was rejected.`
        }
      }));
      await fetchCertData();
    } catch (err) {
      setActionError(err.response?.data?.detail || "Rejection failed.");
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleFileUploadRenew = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError("");
    setSuccess("");
    setRenewing(true);

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const response = await api.post("/certs/renew/request", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });
      setSuccess(response.data.message || "Certificate renewal request submitted successfully.");
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "📥",
          title: "Certificate Renewal Requested",
          description: `Certificate renewal request submitted by ${currentUser?.username || "Admin"}.`
        }
      }));
      setSelectedFile(null);
      await fetchCertData();
    } catch (err) {
      setError(err.response?.data?.detail || "Certificate upload renewal request failed.");
    } finally {
      setRenewing(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-container">
        <span className="spinner-large"></span>
        <p>Syncing Keys & Certificate Authorities...</p>
      </div>
    );
  }

  // Cert status formatting
  let statusBadge = "status-success";
  let statusText = "Valid & Trusted";
  if (activeCert?.status === "warning") {
    statusBadge = "status-warning";
    statusText = "Expiring Soon";
  } else if (activeCert?.status === "expired") {
    statusBadge = "status-danger";
    statusText = "Expired";
  }

  return (
    <div className="certs-view fade-in">
      <div className="glass-card header-banner-card">
        <h2>Certificate & Key Governance</h2>
        <p className="text-secondary">
          Monitor signature certificate validation ranges, manage organizational roles, and execute key renewals.
        </p>
      </div>

      {success && <div className="toast-alert alert-success">{success}</div>}
      {error && <div className="toast-alert alert-danger">{error}</div>}

      <div className="certs-layout">
        {/* Left Hand Column: Cert Info & History */}
        <div className="certs-main-section">
          {/* Active Cert Card */}
          <div className="glass-card active-cert-detail-card">
            <div className="card-title-flex">
              <h3>Active Code Signing Key</h3>
              <span className={`status-pill ${statusBadge}`}>{statusText}</span>
            </div>
            
            {activeCert && activeCert.status !== "no_cert" ? (
              <div className="cert-meta-grid">
                <div className="meta-item">
                  <label>Common Name (Issuer)</label>
                  <span>{activeCert.issuer}</span>
                </div>
                <div className="meta-item">
                  <label>Certificate Thumbprint (SHA-256)</label>
                  <span className="font-mono text-cyan select-all">{activeCert.thumbprint}</span>
                </div>
                <div className="meta-item">
                  <label>Validity Expiry Date</label>
                  <span>
                    {new Date(activeCert.expiry_date).toLocaleString()} 
                    <strong className="text-secondary font-mono ml-2">({activeCert.days_remaining} days left)</strong>
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-muted text-center py-5">No certificate loaded in server filesystem.</p>
            )}
          </div>

          {/* Certificate History */}
          <div className="glass-card history-cert-card mt-4">
            <h3>Certificate Version Log</h3>
            <div className="table-responsive">
              <table className="audit-table full-width">
                <thead>
                  <tr>
                    <th>Thumbprint</th>
                    <th>Issuer</th>
                    <th>Valid Through</th>
                    <th>Status</th>
                    <th>Renewed By</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((cert) => (
                    <tr key={cert.id} className={cert.is_active ? "active-cert-row" : ""}>
                      <td className="font-mono text-secondary" title={cert.thumbprint}>
                        {cert.thumbprint.substring(0, 16)}...
                      </td>
                      <td>{cert.issuer}</td>
                      <td className="font-mono text-secondary">
                        {new Date(cert.valid_to).toLocaleDateString()}
                      </td>
                      <td>
                        {cert.is_active ? (
                          <span className="status-pill status-success">ACTIVE</span>
                        ) : (
                          <span className="status-pill status-secondary">ARCHIVED</span>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-user">{cert.renewed_by}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          
          {/* Pending Approvals Section (Admin only) */}
          {currentUser?.role === "Admin" && (
            <div className="glass-card mt-4">
              <h3>Pending Renewal Approvals</h3>
              <p className="text-secondary mt-1">Review and approve certificate renewal requests submitted by other administrators.</p>
              {actionError && <div className="alert-box alert-danger mt-2">{actionError}</div>}
              {pendingRequests.length === 0 ? (
                <p className="text-muted mt-3">No pending certificate renewal requests.</p>
              ) : (
                <div className="table-responsive mt-3">
                  <table className="audit-table full-width">
                    <thead>
                      <tr>
                        <th>Request ID</th>
                        <th>Requester</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Approve</th>
                        <th>Reject</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingRequests.map((req) => {
                        const isRequester = req.requested_by_username === currentUser?.username;
                        return (
                          <tr key={req.id}>
                            <td className="font-mono">{req.id}</td>
                            <td>
                              <span className="badge badge-user">{req.requested_by_username}</span>
                            </td>
                            <td>{new Date(req.requested_at).toLocaleString()}</td>
                            <td>
                              <span className="status-pill status-warning" style={{ fontSize: "0.8rem" }}>
                                {req.status.toUpperCase()}
                              </span>
                            </td>
                            <td>
                              {isRequester ? (
                                <button
                                  className="btn btn-success"
                                  style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", opacity: 0.5, cursor: "not-allowed" }}
                                  disabled
                                >
                                  Awaiting Another Admin
                                </button>
                              ) : (
                                <button
                                  className="btn btn-success"
                                  style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", background: "var(--color-green)", borderColor: "var(--color-green)", color: "#fff" }}
                                  onClick={() => handleApprove(req.id)}
                                >
                                  Approve
                                </button>
                              )}
                            </td>
                            <td>
                              {isRequester ? (
                                <button
                                  className="btn btn-danger"
                                  style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", opacity: 0.5, cursor: "not-allowed" }}
                                  disabled
                                >
                                  Reject
                                </button>
                              ) : (
                                <button
                                  className="btn btn-danger"
                                  style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", background: "var(--color-red)", borderColor: "var(--color-red)", color: "#fff" }}
                                  onClick={() => handleReject(req.id)}
                                >
                                  Reject
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Hand Column: Admin Actions (Renewal + User Management) */}
        <div className="certs-sidebar-section">
          {/* Renewal Console */}
          <RoleGuard allowedRoles={["Admin"]}>
            <div className="glass-card renewal-console-card">
              <h3>Certificate Renewal</h3>
              <p className="text-secondary mt-1">Upload an enterprise PFX certificate. Renewal requests require dual-administrator verification.</p>
              
              <div className="renewal-options mt-4">
                {/* Upload custom PFX */}
                <div className="renewal-option-group">
                  <h4>Upload PFX Certificate</h4>
                  <p className="text-muted">Deploy an existing organization certificate from active directory. Awaiting approval from a different Admin before activation.</p>
                  <form onSubmit={handleFileUploadRenew} className="mt-2">
                    <input
                      type="file"
                      accept=".pfx"
                      onChange={handleFileChange}
                      className="input-file-custom"
                      disabled={renewing}
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-block mt-2"
                      disabled={!selectedFile || renewing}
                    >
                      {renewing ? <span className="spinner"></span> : "Submit Renewal Request"}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </RoleGuard>
        </div>
      </div>
    </div>
  );
};

export default CertManagement;
