import React from "react";

/**
 * RoleGuard restricts rendering of child components based on user role.
 *
 * @param {Object} props
 * @param {string[]} props.allowedRoles - List of roles permitted to view the content.
 * @param {React.ReactNode} props.children - Component to show if allowed.
 * @param {boolean} [props.fallback=false] - If true, displays a visual Access Denied card. If false, returns null.
 */
const RoleGuard = ({ allowedRoles, children, fallback = false }) => {
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const userRole = user ? user.role : null;

  const isAllowed = userRole && allowedRoles.includes(userRole);

  if (isAllowed) {
    return <>{children}</>;
  }

  if (fallback) {
    return (
      <div className="glass-card access-denied-card text-center fade-in">
        <div className="access-denied-icon">🛑</div>
        <h2 className="glow-text-error">Access Restricted</h2>
        <p className="text-muted">
          Your role is <strong>{userRole || "Viewer"}</strong>. You need one of the following roles
          to view this page: {allowedRoles.join(", ")}.
        </p>
        <p className="text-secondary">
          Please contact an administrator if you believe this is in error.
        </p>
      </div>
    );
  }

  return null;
};

export default RoleGuard;
