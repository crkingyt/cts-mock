import React, { useState, useEffect } from "react";
import Login from "./Login";
import SignUp from "./SignUp";
import Dashboard from "./Dashboard";
import UploadSign from "./UploadSign";
import Verify from "./Verify";
import AuditLog from "./AuditLog";
import CertManagement from "./CertManagement";
import UsersRoles from "./UsersRoles";
import UserProfile from "./UserProfile";
import SystemSettings from "./SystemSettings";
import api from "./api";
import MfaSetup from "./MfaSetup";
import MfaLoginVerify from "./MfaLoginVerify";

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [activePage, setActivePage] = useState("dashboard");
  const [user, setUser] = useState(null);
  const [activeCert, setActiveCert] = useState(null);
  const [mfaPendingInfo, setMfaPendingInfo] = useState(null);
  const [emailSuccessMessage, setEmailSuccessMessage] = useState(false);

  const checkAuth = () => {
    const token = localStorage.getItem("token");
    const userStr = localStorage.getItem("user");
    if (token && userStr) {
      setIsAuthenticated(true);
      setUser(JSON.parse(userStr));
    } else {
      setIsAuthenticated(false);
      setUser(null);
    }
  };

  const fetchCert = async () => {
    try {
      const res = await api.get("/certs/info");
      setActiveCert(res.data);
    } catch {
      // Ignore cert info fetch error
    }
  };

  useEffect(() => {
    checkAuth();
    if (window.location.pathname === "/mfa") {
      setActivePage("mfa");
    }

    // Listen to unauthorized event dispatched from api.js
    const handleAuthExpired = () => {
      setIsAuthenticated(false);
      setUser(null);
      setActivePage("dashboard");
    };

    window.addEventListener("auth-expired", handleAuthExpired);
    return () => {
      window.removeEventListener("auth-expired", handleAuthExpired);
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchCert();
    }
  }, [isAuthenticated]);

  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    if (user) {
      const stored = localStorage.getItem(`notifications_${user.username}`);
      if (stored) {
        setNotifications(JSON.parse(stored));
      } else {
        const defaults = [
          {
            id: 1,
            icon: "👤",
            title: "New User Registered",
            description: `User account '${user.username}' created successfully.`,
            timestamp: "1 day ago",
            read: true
          },
          {
            id: 2,
            icon: "⚠️",
            title: "Certificate Expiry Warning",
            description: "Signing certificate active_cert.pfx expires in 364 days.",
            timestamp: "3 hours ago",
            read: false
          },
          {
            id: 3,
            icon: "🔓",
            title: "MFA Disabled",
            description: "Multi-Factor Authentication is currently disabled. Please configure it in your profile.",
            timestamp: "2 hours ago",
            read: user.mfa_enabled ? true : false
          }
        ];
        if (!user.email_verified) {
          defaults.unshift({
            id: 4,
            icon: "✉️",
            title: "Email Verification Required",
            description: "Your email address has not been verified. Please verify your email.",
            timestamp: "Just now",
            read: false,
            isEmailWarning: true
          });
        }
        setNotifications(defaults);
        localStorage.setItem(`notifications_${user.username}`, JSON.stringify(defaults));
      }
    }
  }, [user]);

  const saveNotifications = (newNotifs) => {
    setNotifications(newNotifs);
    if (user) {
      localStorage.setItem(`notifications_${user.username}`, JSON.stringify(newNotifs));
    }
  };

  const addNotification = (icon, title, description, isEmailWarning = false) => {
    const newNotif = {
      id: Date.now(),
      icon,
      title,
      description,
      timestamp: "Just now",
      read: false,
      isEmailWarning
    };
    setNotifications((prev) => {
      const updated = [newNotif, ...prev.filter(n => !(isEmailWarning && n.isEmailWarning))];
      if (user) {
        localStorage.setItem(`notifications_${user.username}`, JSON.stringify(updated));
      }
      return updated;
    });
  };

  const markAllAsRead = () => {
    const updated = notifications.map(n => ({ ...n, read: true }));
    saveNotifications(updated);
  };

  const toggleRead = (id) => {
    const updated = notifications.map(n => n.id === id ? { ...n, read: true } : n);
    saveNotifications(updated);
  };

  const handleVerifyEmail = async () => {
    try {
      await api.post("/users/verify-email");
      const updatedUser = { ...user, email_verified: true };
      setUser(updatedUser);
      localStorage.setItem("user", JSON.stringify(updatedUser));
      
      const updatedNotifs = notifications.filter(n => !n.isEmailWarning);
      updatedNotifs.unshift({
        id: Date.now(),
        icon: "✅",
        title: "Email Verified Successfully",
        description: "Your email address has been successfully verified.",
        timestamp: "Just now",
        read: false
      });
      saveNotifications(updatedNotifs);
      setEmailSuccessMessage(true);
      setTimeout(() => {
        setEmailSuccessMessage(false);
      }, 4000);
    } catch (err) {
      console.error("Failed to verify email:", err);
    }
  };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest(".notification-wrapper")) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  useEffect(() => {
    const handleAppNotification = (e) => {
      const { icon, title, description } = e.detail;
      addNotification(icon, title, description);
    };
    window.addEventListener("app-notification", handleAppNotification);
    return () => window.removeEventListener("app-notification", handleAppNotification);
  }, [notifications, user]);

  const handleLoginSuccess = () => {
    checkAuth();
    setActivePage("dashboard");
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setIsAuthenticated(false);
    setUser(null);
    setActivePage("dashboard");
  };

  if (!isAuthenticated) {
    if (activePage === "mfa" && mfaPendingInfo) {
      return (
        <div className="app-dark-theme flex-center">
          <MfaLoginVerify
            mfaPendingInfo={mfaPendingInfo}
            onLoginSuccess={handleLoginSuccess}
            onCancel={() => {
              setMfaPendingInfo(null);
              setActivePage("dashboard");
              window.history.pushState({}, "", "/");
            }}
          />
        </div>
      );
    }
    if (isSignUp) {
      return (
        <div className="app-dark-theme flex-center">
          <SignUp navigateToLogin={() => setIsSignUp(false)} />
        </div>
      );
    }
    return (
      <div className="app-dark-theme flex-center">
        <Login 
          onLoginSuccess={handleLoginSuccess} 
          navigateToSignUp={() => setIsSignUp(true)} 
          onMfaRequired={(info) => {
            setMfaPendingInfo(info);
            setActivePage("mfa");
            window.history.pushState({}, "", "/mfa");
          }}
        />
      </div>
    );
  }

  // Helper to render the active page
  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <Dashboard setActivePage={setActivePage} />;
      case "sign":
        return <UploadSign />;
      case "verify":
        return <Verify />;
      case "audit":
        return <AuditLog />;
      case "certs":
        return <CertManagement />;
      case "users":
        return <UsersRoles />;
      case "analytics":
        return <Dashboard setActivePage={setActivePage} />;
      case "settings":
        return <SystemSettings />;
      case "profile":
        return <UserProfile setActivePage={setActivePage} />;
      case "mfa":
        return <MfaSetup onBackToProfile={() => setActivePage("profile")} />;
      default:
        return <Dashboard setActivePage={setActivePage} />;
    }
  };

  const getPageTitle = () => {
    switch (activePage) {
      case "dashboard": return "Dashboard";
      case "sign": return "Sign File";
      case "verify": return "Verify File";
      case "audit": return "Audit Logs";
      case "certs": return "Certificate Management";
      case "users": return "Users & Roles";
      case "analytics": return "Analytics";
      case "settings": return "Settings";
      case "profile": return "Profile";
      case "mfa": return "MFA Setup";
      default: return "Dashboard";
    }
  };

  return (
    <div className="app-dark-theme dashboard-layout">
      {/* Sidebar Panel */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <svg className="brand-logo" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1890ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            <path d="m9 11 2 2 4-4" />
          </svg>
          <div className="brand-name">
            <h1>Governed Code-</h1>
            <span className="brand-subtitle">Signing Platform</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <ul>
            <li>
              <button
                className={`nav-btn ${activePage === "dashboard" || activePage === "analytics" ? "active" : ""}`}
                onClick={() => setActivePage("dashboard")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="9" />
                    <rect x="14" y="3" width="7" height="5" />
                    <rect x="14" y="12" width="7" height="9" />
                    <rect x="3" y="16" width="7" height="5" />
                  </svg>
                  Dashboard
                </span>
              </button>
            </li>
            
            {user && ["Admin", "Signer"].includes(user.role) && (
              <li>
                <button
                  className={`nav-btn ${activePage === "sign" ? "active" : ""}`}
                  onClick={() => setActivePage("sign")}
                >
                  <span className="nav-btn-link-content">
                    <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    Sign File
                  </span>
                </button>
              </li>
            )}
            
            <li>
              <button
                className={`nav-btn ${activePage === "verify" ? "active" : ""}`}
                onClick={() => setActivePage("verify")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="m9 11 2 2 4-4" />
                  </svg>
                  Verify File
                </span>
              </button>
            </li>
            
            <li>
              <button
                className={`nav-btn ${activePage === "audit" ? "active" : ""}`}
                onClick={() => setActivePage("audit")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                    <path d="M16 13H8" />
                    <path d="M16 17H8" />
                  </svg>
                  Audit Logs
                </span>
              </button>
            </li>
            
            <li>
              <button
                className={`nav-btn ${activePage === "certs" ? "active" : ""}`}
                onClick={() => setActivePage("certs")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                  </svg>
                  Certificate Management
                </span>
              </button>
            </li>

            {user && user.role === "Admin" && (
              <li>
                <button
                  className={`nav-btn ${activePage === "users" ? "active" : ""}`}
                  onClick={() => setActivePage("users")}
                >
                  <span className="nav-btn-link-content">
                    <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    Users & Roles
                  </span>
                  <svg className="nav-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </li>
            )}

            <li>
              <button
                className={`nav-btn ${activePage === "analytics" ? "active" : ""}`}
                onClick={() => setActivePage("analytics")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="20" x2="18" y2="10" />
                    <line x1="12" y1="20" x2="12" y2="4" />
                    <line x1="6" y1="20" x2="6" y2="14" />
                  </svg>
                  Analytics
                </span>
              </button>
            </li>

            <li>
              <button
                className={`nav-btn ${activePage === "settings" ? "active" : ""}`}
                onClick={() => setActivePage("settings")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  Settings
                </span>
              </button>
            </li>

            <li>
              <button
                className={`nav-btn ${activePage === "profile" ? "active" : ""}`}
                onClick={() => setActivePage("profile")}
              >
                <span className="nav-btn-link-content">
                  <svg className="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  Profile
                </span>
              </button>
            </li>
          </ul>
        </nav>

        {/* User profile & cert section inside sidebar */}
        <div className="sidebar-footer">
          <div className="sidebar-cert-card">
            <h4>Certificate Status</h4>
            <div className="sidebar-cert-status">
              <span className="sidebar-cert-badge">
                {activeCert?.status === "valid" ? "Valid" : activeCert?.status === "warning" ? "Warning" : "Invalid"}
              </span>
              <span className="sidebar-cert-subtitle">P-256 ECC</span>
            </div>
            <div className="sidebar-cert-expiry">
              Expires in <span className="sidebar-cert-days">{activeCert?.days_remaining ?? 34} days</span>
            </div>
            <button className="sidebar-cert-btn" onClick={() => setActivePage("certs")}>
              View Certificate
            </button>
          </div>
          
          <div className="sidebar-copyright">
            © 2025 Code Signing Platform<br/>v1.0.0
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-content">
        <header className="content-header">
          <div className="header-left">
            <button className="menu-toggle" onClick={() => setActivePage("dashboard")}>☰</button>
            <div className="header-title">
              <h2>{getPageTitle()}</h2>
            </div>
          </div>
          
          <div className="header-search">
            <span className="header-search-icon">🔍</span>
            <input type="text" placeholder="Search anything..." readOnly />
            <span className="header-search-shortcut">Ctrl /</span>
          </div>
          
          <div className="header-right" style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
            <div className="notification-wrapper" style={{ position: "relative" }}>
              <button 
                className="notification-bell-btn" 
                onClick={() => setShowNotifications(!showNotifications)}
                style={{ 
                  background: "none", 
                  border: "none", 
                  cursor: "pointer", 
                  fontSize: "1.3rem", 
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "0.25rem"
                }}
              >
                🔔
                {notifications.filter(n => !n.read).length > 0 && (
                  <span className="bell-badge" style={{
                    position: "absolute",
                    top: "-4px",
                    right: "-4px",
                    minWidth: "16px",
                    height: "16px",
                    background: "var(--color-red, #ff4d4f)",
                    color: "#ffffff",
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "0 4px"
                  }}>
                    {notifications.filter(n => !n.read).length}
                  </span>
                )}
              </button>
              
              {showNotifications && (
                <div className="notification-dropdown glass-card shadow-lg" style={{
                  position: "absolute",
                  top: "100%",
                  right: 0,
                  width: "360px",
                  maxHeight: "480px",
                  overflowY: "auto",
                  zIndex: 1000,
                  background: "var(--bg-card, #ffffff)",
                  border: "1px solid var(--border-color, #eef2f6)",
                  borderRadius: "12px",
                  padding: "1rem",
                  marginTop: "0.75rem",
                  boxShadow: "0 10px 25px rgba(0, 0, 0, 0.15)",
                  animation: "fadeIn 0.2s ease-out"
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", borderBottom: "1px solid var(--border-color, #eef2f6)", paddingBottom: "0.5rem" }}>
                    <h4 style={{ margin: 0, fontWeight: 700, fontSize: "0.95rem", color: "var(--text-primary, #1e293b)" }}>Notifications</h4>
                    <button 
                      onClick={markAllAsRead} 
                      className="btn-link"
                      style={{ fontSize: "0.78rem", background: "none", border: "none", cursor: "pointer", color: "var(--color-blue, #1890ff)", fontWeight: 600 }}
                    >
                      Mark All as Read
                    </button>
                  </div>
                  
                  {notifications.length === 0 ? (
                    <p style={{ textAlign: "center", color: "var(--text-muted, #94a3b8)", fontSize: "0.85rem", padding: "1.5rem 0" }}>No notifications</p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                      {notifications.map(n => (
                        <div 
                          key={n.id} 
                          onClick={() => toggleRead(n.id)}
                          style={{
                            display: "flex",
                            gap: "0.75rem",
                            padding: "0.75rem",
                            borderRadius: "8px",
                            background: n.read ? "transparent" : "var(--bg-card-subtle, #f8fafc)",
                            border: n.read ? "1px solid transparent" : "1px solid rgba(24, 144, 255, 0.15)",
                            cursor: "pointer",
                            transition: "background 0.2s"
                          }}
                          className="notification-item"
                        >
                          <div style={{ fontSize: "1.25rem", marginTop: "0.1rem" }}>{n.icon}</div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: n.read ? 600 : 700, fontSize: "0.85rem", color: "var(--text-primary, #1e293b)" }}>{n.title}</div>
                            <div style={{ fontSize: "0.78rem", color: "var(--text-secondary, #64748b)", marginTop: "0.15rem", lineHeight: "1.3" }}>
                              {n.description}
                            </div>
                            {n.isEmailWarning && (
                              <div style={{ marginTop: "0.5rem" }} onClick={(e) => e.stopPropagation()}>
                                <button 
                                  onClick={handleVerifyEmail}
                                  className="btn btn-primary"
                                  style={{ padding: "0.25rem 0.75rem", fontSize: "0.72rem", display: "flex", alignItems: "center", gap: "0.25rem" }}
                                >
                                  Verify Email
                                </button>
                              </div>
                            )}
                            <div style={{ fontSize: "0.68rem", color: "var(--text-muted, #94a3b8)", marginTop: "0.4rem" }}>{n.timestamp}</div>
                          </div>
                          {!n.read && (
                            <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--color-blue, #1890ff)", alignSelf: "center", flexShrink: 0 }}></div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <div style={{ borderTop: "1px solid var(--border-color, #eef2f6)", paddingTop: "0.5rem", marginTop: "0.75rem", textAlign: "center" }}>
                    <button 
                      onClick={() => {
                        setActivePage("dashboard");
                        setShowNotifications(false);
                      }} 
                      className="btn-link"
                      style={{ fontSize: "0.8rem", fontWeight: 600, background: "none", border: "none", cursor: "pointer", color: "var(--color-blue, #1890ff)" }}
                    >
                      View All Notifications
                    </button>
                  </div>
                </div>
              )}
            </div>
            
            <div className="header-user-profile" style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div className="header-user-avatar">
                <div className="user-avatar" style={{ width: "34px", height: "34px", fontSize: "0.8rem", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "50%", background: "var(--color-blue, #1890ff)", fontWeight: "bold" }}>
                  {user?.username?.substring(0, 2).toUpperCase()}
                </div>
              </div>
              <div className="header-user-info" style={{ display: "flex", flexDirection: "column" }}>
                <span className="header-user-name" style={{ display: "flex", alignItems: "center", gap: "0.25rem", fontSize: "0.88rem", fontWeight: 600, color: "var(--text-primary)" }}>
                  👤 {user?.username === "admin" ? "Ram Sharma" : user?.username}
                </span>
                <span className="header-user-role-badge" style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  padding: "0.15rem 0.5rem",
                  borderRadius: "4px",
                  fontSize: "0.7rem",
                  fontWeight: "bold",
                  background: user?.role === "Admin" ? "rgba(24, 144, 255, 0.15)" :
                              user?.role === "Signer" ? "rgba(82, 196, 26, 0.15)" :
                              user?.role === "Approver" ? "rgba(250, 173, 20, 0.15)" :
                              "rgba(140, 140, 140, 0.15)",
                  color: user?.role === "Admin" ? "#1890ff" :
                         user?.role === "Signer" ? "#52c41a" :
                         user?.role === "Approver" ? "#faad14" :
                         "#8c8c8c",
                  marginTop: "0.15rem",
                  alignSelf: "flex-start"
                }}>
                  {user?.role === "Admin" ? "🟦 Administrator" :
                   user?.role === "Signer" ? "🟩 Signer" :
                   user?.role === "Approver" ? "🟨 Approver" :
                   "⬜ Viewer"}
                </span>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={handleLogout}
                style={{ padding: "0.35rem 0.75rem", fontSize: "0.75rem", marginLeft: "0.5rem" }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </header>

        {user && !user.email_verified && (
          <div className="alert-box alert-warning fade-in" style={{
            margin: "1.5rem 1.75rem 0 1.75rem",
            padding: "1rem 1.5rem",
            borderRadius: "8px",
            border: "1px solid rgba(250, 173, 20, 0.25)",
            background: "var(--color-yellow-light, rgba(250, 173, 20, 0.08))",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem"
          }}>
            <div style={{ flex: 1 }}>
              <strong style={{ display: "block", fontSize: "0.95rem", color: "var(--text-primary)", marginBottom: "0.25rem" }}>
                ⚠️ Email Verification Required
              </strong>
              <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.4" }}>
                Your email address has not been verified. Please verify your email to receive: Certificate expiry alerts, Security alerts, Password reset emails, and Approval notifications.
              </span>
            </div>
            <button 
              onClick={handleVerifyEmail}
              className="btn btn-primary"
              style={{ flexShrink: 0, padding: "0.45rem 1rem", fontSize: "0.82rem", fontWeight: 700 }}
            >
              Verify Email
            </button>
          </div>
        )}

        {emailSuccessMessage && (
          <div className="alert-box alert-success fade-in" style={{
            margin: "1.5rem 1.75rem 0 1.75rem",
            padding: "1rem 1.5rem",
            borderRadius: "8px",
            border: "1px solid rgba(82, 196, 26, 0.25)",
            background: "var(--color-green-light, rgba(82, 196, 26, 0.08))",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem"
          }}>
            <span style={{ fontSize: "1.2rem" }}>✅</span>
            <strong style={{ fontSize: "0.95rem", color: "#22c55e" }}>Email Verified Successfully</strong>
          </div>
        )}

        <section className="content-body">
          {renderPage()}
        </section>
      </main>
    </div>
  );
};

export default App;
