import React, { useState, useEffect } from "react";
import api from "./api";
import RoleGuard from "./RoleGuard";

const UsersRoles = () => {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchUsers = async () => {
    try {
      const res = await api.get("/users");
      setUsers(res.data);
      setError("");
    } catch {
      setError("Failed to fetch user directory.");
    }
  };

  const initData = async () => {
    setLoading(true);
    const userStr = localStorage.getItem("user");
    if (userStr) {
      setCurrentUser(JSON.parse(userStr));
    }
    await fetchUsers();
    setLoading(false);
  };

  useEffect(() => {
    initData();
  }, []);

  const handleRoleChange = async (userId, newRole) => {
    setError("");
    setSuccess("");
    try {
      await api.post(`/users/${userId}/role`, { role: newRole });
      setSuccess("Role updated successfully.");
      await fetchUsers();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update role.");
    }
  };

  if (loading) {
    return (
      <div className="loading-container">
        <span className="spinner-large"></span>
        <p>Loading User Administration Directory...</p>
      </div>
    );
  }

  return (
    <div className="users-roles-view fade-in">
      {error && <div className="toast-alert alert-danger">{error}</div>}
      {success && <div className="toast-alert alert-success">{success}</div>}

      <RoleGuard allowedRoles={["Admin"]}>
        <div className="glass-card">
          <div className="card-header-actions" style={{ marginBottom: "1.5rem" }}>
            <div>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700 }}>Team Directory & Role Administration</h3>
              <p className="text-secondary mt-1" style={{ fontSize: "0.85rem" }}>
                Manage team memberships, rotate roles, and audit access authorization credentials.
              </p>
            </div>
          </div>

          <div className="table-responsive">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>User Profile</th>
                  <th>Email Address</th>
                  <th>Private API Key Snippet</th>
                  <th>Assigned System Role</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.username === currentUser?.username;
                  
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <div className="user-avatar" style={{ width: "32px", height: "32px", fontSize: "0.8rem", color: "#fff", flexShrink: 0 }}>
                            {u.username.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <span style={{ fontWeight: 600, display: "block" }}>
                              {u.username} {isSelf && <span style={{ fontSize: "0.75rem", color: "var(--color-blue)", fontWeight: 500 }}>(You)</span>}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="text-secondary">{u.email}</td>
                      <td>
                        {u.api_key ? (
                          <span className="font-mono text-blue" style={{ fontSize: "0.8rem" }}>
                            {u.api_key.substring(0, 15)}...
                          </span>
                        ) : (
                          <span className="text-muted" style={{ fontSize: "0.8rem" }}>No Key Active</span>
                        )}
                      </td>
                      <td>
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          disabled={isSelf}
                          className="role-selector-admin"
                          style={{ padding: "0.35rem 0.5rem", borderRadius: "6px", width: "auto", fontSize: "0.82rem" }}
                        >
                          <option value="Admin">Admin</option>
                          <option value="Signer">Signer</option>
                          <option value="Approver">Approver</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </RoleGuard>
    </div>
  );
};

export default UsersRoles;
