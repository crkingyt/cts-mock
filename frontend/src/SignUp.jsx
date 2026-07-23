import React, { useState } from "react";
import api from "./api";

const SignUp = ({ navigateToLogin }) => {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Viewer");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      await api.post("/signup", {
        username,
        email,
        password,
        role,
      });

      setSuccess("Account created successfully! Redirecting to login...");
      setTimeout(() => {
        navigateToLogin();
      }, 2000);
    } catch (err) {
      if (err.response && err.response.data) {
        setError(err.response.data.detail || "Sign up failed.");
      } else {
        setError("Network error. Make sure the backend is running.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container fade-in">
      <div className="auth-card glass-card">
        <div className="auth-header">
          <div className="logo-glow">🛡️</div>
          <h2>Create Account</h2>
          <p className="text-secondary">Governed Code-Signing Platform</p>
        </div>

        {error && <div className="alert-box alert-danger">{error}</div>}
        {success && <div className="alert-box alert-success">{success}</div>}

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input
              type="text"
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. jdoe"
              required
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. jdoe@company.com"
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
              placeholder="Min 6 characters"
              required
              minLength={6}
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="role">Assign Role</label>
            <select
              id="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={loading}
            >
              <option value="Viewer">Viewer (Read-only)</option>
              <option value="Signer">Signer (Can sign files)</option>
              <option value="Approver">Approver (Review activity)</option>
              <option value="Admin">Admin (Full Control)</option>
            </select>
          </div>

          <button type="submit" className="btn btn-primary btn-block glow-button" disabled={loading}>
            {loading ? <span className="spinner"></span> : "Register"}
          </button>
        </form>

        <div className="auth-footer text-center">
          <p className="text-secondary">
            Already have an account?{" "}
            <button className="btn-link" onClick={navigateToLogin} disabled={loading}>
              Sign In
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default SignUp;
