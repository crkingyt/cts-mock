import React, { useState, useEffect, useCallback } from "react";
import api from "./api";

const AuditLog = () => {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState(null);
  
  const limit = 15;

  const userStr = localStorage.getItem("user");
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isAdmin = currentUser?.role === "Admin";

  const handleVerifyIntegrity = async () => {
    setVerifying(true);
    setVerificationResult(null);
    try {
      const res = await api.get("/audit/verify-integrity");
      setVerificationResult(res.data);
      
      const { valid } = res.data;
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: valid ? "💚" : "💔",
          title: valid ? "Audit Integrity Verified" : "Audit Integrity Failed",
          description: valid 
            ? "Cryptographic audit hash chain verification passed successfully." 
            : "CRITICAL: Audit ledger hash verification mismatch detected!"
        }
      }));
    } catch (err) {
      setError(err.response?.data?.detail || "Integrity check failed to execute.");
    } finally {
      setVerifying(false);
    }
  };

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const offset = (page - 1) * limit;
      const response = await api.get(
        `/audit/history?limit=${limit}&offset=${offset}&search=${encodeURIComponent(search)}`
      );
      setLogs(response.data.records);
      setTotal(response.data.total);
      setError("");
    } catch {
      setError("Failed to retrieve audit log data.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1); // Reset to page 1 on new search
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="audit-view fade-in">
      <div className="glass-card header-banner-card">
        <h2>Governance Audit Ledger</h2>
        <p className="text-secondary">
          A tamper-evident, read-only log documenting every digital signature and verification event across the organization.
        </p>
      </div>

      <div className="glass-card audit-container-card">
        {/* Controls header */}
        <div className="audit-controls">
          <div className="search-bar">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="Search by filename, operator, action or result..."
              value={search}
              onChange={handleSearchChange}
            />
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {isAdmin && (
              <button 
                className="btn btn-primary" 
                onClick={handleVerifyIntegrity}
                disabled={verifying}
              >
                {verifying ? "Verifying..." : "Verify Log Integrity"}
              </button>
            )}
            <button className="btn btn-secondary" onClick={fetchLogs}>
              Refresh Ledger
            </button>
          </div>
        </div>

        {verificationResult && (
          <div className={`alert-box ${verificationResult.valid ? "alert-success" : "alert-danger"} mt-3 fade-in`} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", padding: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", width: "100%" }}>
              <span style={{ fontSize: "1.2rem" }}>
                {verificationResult.valid ? "✅" : "🚨"}
              </span>
              <div>
                {verificationResult.valid ? (
                  <span className="status-pill status-success" style={{ fontWeight: "bold", padding: "0.25rem 0.5rem", borderRadius: "4px", display: "inline-block", marginRight: "0.5rem", background: "var(--color-green)", color: "#fff", fontSize: "0.8rem" }}>
                    Integrity OK
                  </span>
                ) : (
                  <span className="status-pill status-danger" style={{ fontWeight: "bold", padding: "0.25rem 0.5rem", borderRadius: "4px", display: "inline-block", marginRight: "0.5rem", background: "var(--color-red)", color: "#fff", fontSize: "0.8rem" }}>
                    Tampering Detected
                  </span>
                )}
                <strong style={{ fontSize: "0.95rem" }}>
                  {verificationResult.valid ? "Ledger Integrity Verified" : "CRITICAL: Log Tampering Detected!"}
                </strong>
              </div>
              <button 
                className="btn-link" 
                onClick={() => setVerificationResult(null)} 
                style={{ marginLeft: "auto", color: "inherit", textDecoration: "none", fontWeight: "bold" }}
              >
                ✕
              </button>
            </div>
            
            <div style={{ paddingLeft: "2.2rem" }}>
              {verificationResult.valid ? (
                <span className="text-secondary" style={{ fontSize: "0.88rem" }}>
                  All {verificationResult.total_rows_checked} audit entries successfully matched expected cryptographic hashes.
                </span>
              ) : (
                <div>
                  <span className="text-secondary" style={{ fontSize: "0.88rem" }}>
                    Cryptographic chain broken starting at <strong>Entry ID {verificationResult.first_mismatch_row_id}</strong>. Subsequent log entries are suspect.
                  </span>
                  {verificationResult.corrupted_row_ids && verificationResult.corrupted_row_ids.length > 0 && (
                    <div style={{ marginTop: "0.5rem", fontSize: "0.85rem", color: "var(--color-red)" }}>
                      <strong>Failed Row IDs:</strong> {verificationResult.corrupted_row_ids.join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {error && <div className="alert-box alert-danger mt-3">{error}</div>}

        {/* Audit Table */}
        <div className="table-responsive mt-4">
          <table className="audit-table full-width">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Operator</th>
                <th>Action</th>
                <th>Filename</th>
                <th>Extension</th>
                <th>Pre-Sign SHA-256</th>
                <th>Post-Sign SHA-256</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-5">
                    <span className="spinner"></span>
                    <p className="mt-2 text-secondary">Querying Ledger Database...</p>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-5 text-muted">
                    No matching audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className={log.action === "scan_blocked" ? "audit-row-blocked" : ""}>
                    <td className="font-mono text-secondary">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td>
                      <span className="badge badge-user">{log.username}</span>
                    </td>
                    <td>
                      <span className={`badge badge-${log.action}`}>
                        {log.action.toUpperCase()}
                      </span>
                    </td>
                    <td className="file-cell" title={log.filename}>
                      {log.filename}
                    </td>
                    <td className="font-mono text-secondary">{log.file_format}</td>
                    <td className="hash-cell font-mono" title={log.hash_before}>
                      {log.hash_before ? `${log.hash_before.substring(0, 10)}...` : "—"}
                    </td>
                    <td className="hash-cell font-mono text-cyan" title={log.hash_after}>
                      {log.hash_after ? `${log.hash_after.substring(0, 10)}...` : "—"}
                    </td>
                    <td>
                      <span className={`status-pill status-${log.result}`}>
                        {log.result.toUpperCase()}
                      </span>
                      {log.scan_signature_name && (
                        <div style={{ fontSize: "0.7rem", color: "var(--color-red)", marginTop: "0.2rem", fontWeight: "600" }}>
                          [{log.scan_signature_name}]
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="audit-pagination">
          <span className="pagination-info text-secondary">
            Showing Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total entries)
          </span>
          <div className="pagination-buttons">
            <button
              className="btn btn-secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <button
              className="btn btn-secondary ml-2"
              disabled={page >= totalPages || loading}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuditLog;
