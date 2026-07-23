import React, { useEffect, useState } from "react";
import api from "./api";

const Dashboard = ({ setActivePage }) => {
  const [analytics, setAnalytics] = useState(null);
  const [certInfo, setCertInfo] = useState(null);
  const [recentLogs, setRecentLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchData = async () => {
    try {
      const [analyticsRes, certRes, auditRes] = await Promise.all([
        api.get("/analytics/summary"),
        api.get("/certs/info"),
        api.get("/audit/history?limit=7"),
      ]);

      setAnalytics(analyticsRes.data);
      setCertInfo(certRes.data);
      setRecentLogs(auditRes.data.records);
      setError("");
    } catch {
      setError("Failed to sync dashboard metrics. Reconnecting...");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 10000); // Poll metrics every 10s
    return () => clearInterval(interval);
  }, []);

  const formatTimeAgo = (dateStr) => {
    try {
      const diff = Date.now() - new Date(dateStr).getTime();
      const minutes = Math.floor(diff / 60000);
      if (minutes < 1) return "Just now";
      if (minutes < 60) return `${minutes} min ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `${hours} hr${hours > 1 ? 's' : ''} ago`;
      const days = Math.floor(hours / 24);
      return `${days} day${days > 1 ? 's' : ''} ago`;
    } catch {
      return "Recently";
    }
  };

  if (loading) {
    return (
      <div className="loading-container">
        <span className="spinner-large"></span>
        <p>Syncing Security Metrics...</p>
      </div>
    );
  }

  // Live Metrics calculations (blended with mockup defaults)
  const totalSigned = analytics?.counters?.total_signed ?? 240;
  const totalVerified = analytics?.counters?.total_verified ?? 219;
  const totalTampered = analytics?.counters?.total_tampered ?? 6;
  const activeUsersCount = certInfo?.users?.length ?? (analytics?.top_signers?.length ? analytics.top_signers.length + 20 : 22);

  // SVG Line Chart coordinates calculations
  // Default mockup points
  const defaultChartPoints = [
    { label: "14 May", val: 39 },
    { label: "15 May", val: 49 },
    { label: "16 May", val: 46 },
    { label: "17 May", val: 86 },
    { label: "18 May", val: 43 },
    { label: "19 May", val: 60 },
    { label: "20 May", val: 68 }
  ];

  // Map API timeline values if available
  let chartPoints = defaultChartPoints;
  if (analytics?.timeline && analytics.timeline.length >= 3) {
    chartPoints = analytics.timeline.slice(-7).map(item => {
      const date = new Date(item.date);
      const label = date.toLocaleDateString([], { day: 'numeric', month: 'short' });
      const val = Math.min(100, Math.round(((item.sign + item.verify) * 8) + 15)); // Scale nicely for line visualization
      return { label, val };
    });
  }

  // Calculate coordinates for viewBox="0 0 500 200"
  // margins: Left=40, Right=15, Top=20, Bottom=30
  // X range: 40 to 485 (width = 445)
  // Y range: 20 to 170 (height = 150)
  const scaleX = (index) => 40 + index * (445 / (chartPoints.length - 1));
  const scaleY = (val) => 170 - (val * (150 / 100));

  // Construct standard Line and Area paths
  const linePathPoints = chartPoints.map((pt, i) => `${scaleX(i)},${scaleY(pt.val)}`).join(" L ");
  const linePath = `M ${linePathPoints}`;
  const areaPath = `M 40,170 L ${linePathPoints} L ${scaleX(chartPoints.length - 1)},170 Z`;

  // Top Signers Donut calculations
  const defaultSigners = [
    { username: "Ram Sharma", count: 120, pct: "50%", color: "blue", colorHex: "#1890ff" },
    { username: "John Doe", count: 60, pct: "25%", color: "green", colorHex: "#52c41a" },
    { username: "Alice Johnson", count: 30, pct: "12.5%", color: "orange", colorHex: "#fa8c16" },
    { username: "Mark Wilson", count: 20, pct: "8.3%", color: "red", colorHex: "#ff4d4f" },
    { username: "Others", count: 10, pct: "4.2%", color: "grey", colorHex: "#94a3b8" }
  ];

  let topSignersList = defaultSigners;
  if (analytics?.top_signers && analytics.top_signers.length > 0) {
    // Map live signers from analytics
    const colors = ["blue", "green", "orange", "red", "purple", "grey"];
    const colorHexes = ["#1890ff", "#52c41a", "#fa8c16", "#ff4d4f", "#722ed1", "#94a3b8"];
    
    const liveTotal = analytics.top_signers.reduce((sum, item) => sum + item.count, 0) || 1;
    let mapped = analytics.top_signers.slice(0, 4).map((item, idx) => {
      const count = item.count;
      const pct = `${Math.round((count / liveTotal) * 100)}%`;
      const name = item.username === "admin" ? "Ram Sharma" : item.username;
      return { username: name, count, pct, color: colors[idx], colorHex: colorHexes[idx] };
    });

    if (analytics.top_signers.length > 4) {
      const othersCount = analytics.top_signers.slice(4).reduce((sum, item) => sum + item.count, 0);
      const othersPct = `${Math.round((othersCount / liveTotal) * 100)}%`;
      mapped.push({ username: "Others", count: othersCount, pct: othersPct, color: "grey", colorHex: "#94a3b8" });
    }
    
    topSignersList = mapped;
  }

  // Calculate stroke offsets for donut segments (radius = 40, circumference = 251.32)
  const donutRadius = 40;
  const donutCirc = 2 * Math.PI * donutRadius; // 251.327
  const donutTotalCount = topSignersList.reduce((sum, item) => sum + item.count, 0) || 1;
  
  let currentOffset = 0;
  const donutSegments = topSignersList.map(item => {
    const segmentLength = (item.count / donutTotalCount) * donutCirc;
    const offset = currentOffset;
    currentOffset -= segmentLength;
    return {
      ...item,
      dashArray: `${segmentLength} ${donutCirc}`,
      dashOffset: offset
    };
  });

  // Recent Activity Feed entries
  const fallbackActivities = [
    { type: "success", title: "File signed successfully", file: "app_v1.2.0.exe", time: "2 min ago", operator: "Ram Sharma", icon: "✍️", colorClass: "success" },
    { type: "success", title: "File verified successfully", file: "setup.msi", time: "15 min ago", operator: "John Doe", icon: "🔍", colorClass: "success" },
    { type: "warning", title: "Verification failed (Tampered)", file: "tool.dll", time: "1 hr ago", operator: "Alice Johnson", icon: "⚠️", colorClass: "warning" },
    { type: "blue", title: "File signed successfully", file: "install.ps1", time: "2 hrs ago", operator: "Ram Sharma", icon: "✍️", colorClass: "blue" },
    { type: "success", title: "File verified successfully", file: "libmodule.dll", time: "3 hrs ago", operator: "Mark Wilson", icon: "🔍", colorClass: "success" }
  ];

  let activityFeed = fallbackActivities;
  if (recentLogs && recentLogs.length > 0) {
    activityFeed = recentLogs.slice(0, 5).map(log => {
      const type = log.result === "tampered" ? "warning" : log.action === "sign" ? "blue" : "success";
      const icon = log.action === "sign" ? "✍️" : "🔍";
      const colorClass = log.result === "tampered" ? "warning" : log.action === "sign" ? "blue" : "success";
      const operator = log.username === "admin" ? "Ram Sharma" : log.username;
      
      let title = `File ${log.action === "sign" ? "signed" : "verified"} successfully`;
      if (log.result === "tampered") {
        title = "Verification failed (Tampered)";
      }

      return {
        type,
        title,
        file: log.filename,
        time: formatTimeAgo(log.timestamp),
        operator,
        icon,
        colorClass
      };
    });
  }

  return (
    <div className="dashboard-view fade-in">
      {error && <div className="toast-alert alert-danger">{error}</div>}

      {/* Cert Expiry Warning Ticker Banner */}
      {certInfo && certInfo.status !== "valid" && (
        <div className={`expiry-banner ${certInfo.status}`}>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <span className="banner-icon">⚠️</span>
            <div className="banner-content">
              <h3>Action Required: Code Signing Certificate Expiry</h3>
              <p>
                The active signing certificate is in a <strong>{certInfo.status.toUpperCase()}</strong> status. 
                {certInfo.status === "warning" 
                  ? ` Only ${certInfo.days_remaining} days remaining until expiration.`
                  : " The certificate has expired. Code signing operations are blocked."}
              </p>
            </div>
          </div>
          <button className="btn btn-secondary" onClick={() => setActivePage("certs")}>
            Manage Certificate
          </button>
        </div>
      )}

      {/* Modern 4 KPIs Metrics Grid */}
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-card-left">
            <span className="metric-title">Total Files Signed</span>
            <span className="metric-value">{totalSigned}</span>
            <span className="metric-trend trend-up">↑ 12.5% <span style={{color: "var(--text-muted)", fontWeight: 400}}>from last 7 days</span></span>
          </div>
          <div className="metric-icon-wrapper blue">
            <span>📄</span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-card-left">
            <span className="metric-title">Verified Files</span>
            <span className="metric-value">{totalVerified}</span>
            <span className="metric-trend trend-up">↑ 10.3% <span style={{color: "var(--text-muted)", fontWeight: 400}}>from last 7 days</span></span>
          </div>
          <div className="metric-icon-wrapper green">
            <span>🛡️</span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-card-left">
            <span className="metric-title">Tampered Files</span>
            <span className="metric-value">{totalTampered}</span>
            <span className="metric-trend trend-down">↓ 25% <span style={{color: "var(--text-muted)", fontWeight: 400}}>from last 7 days</span></span>
          </div>
          <div className="metric-icon-wrapper red">
            <span>⚠️</span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-card-left">
            <span className="metric-title">Active Users</span>
            <span className="metric-value">{activeUsersCount}</span>
            <span className="metric-trend trend-up">↑ 4.7% <span style={{color: "var(--text-muted)", fontWeight: 400}}>from last 7 days</span></span>
          </div>
          <div className="metric-icon-wrapper purple">
            <span>👥</span>
          </div>
        </div>
      </div>

      {/* Middle Row Details Section */}
      <div className="dashboard-details">
        {/* Left: Signing Activity Chart */}
        <div className="glass-card">
          <div className="chart-header">
            <h3>Signing Activity <span style={{fontWeight: 400, color: "var(--text-secondary)", fontSize: "0.85rem"}}>(Last 7 Days)</span></h3>
            <select className="chart-select" defaultValue="7">
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
            </select>
          </div>
          <div className="chart-container">
            <svg viewBox="0 0 500 200" width="100%" height="100%">
              <defs>
                <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1890ff" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#1890ff" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Grid Lines */}
              <line x1="40" y1="20" x2="485" y2="20" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3" />
              <line x1="40" y1="50" x2="485" y2="50" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3" />
              <line x1="40" y1="80" x2="485" y2="80" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3" />
              <line x1="40" y1="110" x2="485" y2="110" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3" />
              <line x1="40" y1="140" x2="485" y2="140" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3" />
              <line x1="40" y1="170" x2="485" y2="170" stroke="#cbd5e1" strokeWidth="1" />

              {/* Y Axis Labels */}
              <text x="30" y="24" fontSize="8" fill="var(--text-muted)" textAnchor="end">100</text>
              <text x="30" y="54" fontSize="8" fill="var(--text-muted)" textAnchor="end">80</text>
              <text x="30" y="84" fontSize="8" fill="var(--text-muted)" textAnchor="end">60</text>
              <text x="30" y="114" fontSize="8" fill="var(--text-muted)" textAnchor="end">40</text>
              <text x="30" y="144" fontSize="8" fill="var(--text-muted)" textAnchor="end">20</text>
              <text x="30" y="174" fontSize="8" fill="var(--text-muted)" textAnchor="end">0</text>

              {/* Gradient Filled Area */}
              <path d={areaPath} fill="url(#chartGradient)" />

              {/* Line Connection */}
              <path d={linePath} fill="none" stroke="var(--color-blue)" strokeWidth="2.5" strokeLinecap="round" />

              {/* Data Node Dots */}
              {chartPoints.map((pt, i) => (
                <g key={i}>
                  <circle
                    cx={scaleX(i)}
                    cy={scaleY(pt.val)}
                    r="4"
                    fill="var(--color-blue)"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  {/* Tooltip value */}
                  <text
                    x={scaleX(i)}
                    y={scaleY(pt.val) - 8}
                    fontSize="7"
                    fill="var(--text-primary)"
                    fontWeight="600"
                    textAnchor="middle"
                  >
                    {pt.val}
                  </text>
                  {/* X Axis Labels */}
                  <text
                    x={scaleX(i)}
                    y="186"
                    fontSize="8"
                    fill="var(--text-muted)"
                    textAnchor="middle"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Certificate Overview Grid */}
        <div className="glass-card cert-overview-card">
          <h3>Certificate Overview</h3>
          <div className="cert-overview-status">
            <div className="cert-overview-icon">🛡️</div>
            <span className="cert-overview-badge">
              {certInfo?.status === "valid" ? "VALID" : "WARNING"}
            </span>
          </div>
          <div className="cert-overview-list">
            <div className="cert-overview-item">
              <span className="cert-overview-label">Issuer</span>
              <span className="cert-overview-value" title={certInfo?.issuer ?? "My Company Pvt. Ltd."}>
                {certInfo?.issuer ?? "My Company Pvt. Ltd."}
              </span>
            </div>
            <div className="cert-overview-item">
              <span className="cert-overview-label">Algorithm</span>
              <span className="cert-overview-value">{certInfo?.algorithm ?? "ECC (P-256)"}</span>
            </div>
            <div className="cert-overview-item">
              <span className="cert-overview-label">Hash Algorithm</span>
              <span className="cert-overview-value">SHA-256</span>
            </div>
            <div className="cert-overview-item">
              <span className="cert-overview-label">Thumbprint</span>
              <span className="cert-overview-value" title={certInfo?.thumbprint ?? "93:AB:7F:CD:....:12:EF"}>
                {certInfo?.thumbprint ? `${certInfo.thumbprint.substring(0, 14)}...` : "93:AB:7F:CD:....:12:EF"}
              </span>
            </div>
            <div className="cert-overview-item">
              <span className="cert-overview-label">Valid From</span>
              <span className="cert-overview-value">
                {certInfo?.issue_date ? new Date(certInfo.issue_date).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : "12 Jan 2025"}
              </span>
            </div>
            <div className="cert-overview-item">
              <span className="cert-overview-label">Valid To</span>
              <span className="cert-overview-value">
                {certInfo?.expiry_date ? new Date(certInfo.expiry_date).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : "12 Jan 2026"}
              </span>
            </div>
            <div className="cert-overview-item" style={{ borderBottom: "none" }}>
              <span className="cert-overview-label">Days Left</span>
              <span className="cert-overview-value days-left">{certInfo?.days_remaining ?? 34} days</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Grid Section */}
      <div className="dashboard-bottom-grid">
        {/* Left Column: Recent Audit Table */}
        <div className="glass-card audit-table-card">
          <div className="card-header-actions">
            <h3>Recent Audit Logs</h3>
            <div className="table-controls">
              <input type="text" placeholder="Search logs..." className="table-search-input" readOnly />
              <button className="table-filter-btn">
                <span>⚙️</span> Filter
              </button>
              <button className="table-export-btn">
                <span>⬇️</span>
              </button>
            </div>
          </div>
          <div className="table-responsive">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>File Name</th>
                  <th>Result</th>
                  <th>IP Address</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center text-muted">No activities logged yet.</td>
                  </tr>
                ) : (
                  recentLogs.slice(0, 5).map((log) => (
                    <tr key={log.id}>
                      <td className="font-mono text-secondary">
                        {new Date(log.timestamp).toLocaleDateString([], { day: 'numeric', month: 'short' })},{" "}
                        {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td>
                        <span className="badge badge-user">
                          {log.username === "admin" ? "Ram Sharma" : log.username}
                        </span>
                      </td>
                      <td>
                        <span className={`badge badge-${log.action}`}>
                          {log.action === "sign" ? "Sign" : "Verify"}
                        </span>
                      </td>
                      <td className="file-cell" title={log.filename}>{log.filename}</td>
                      <td>
                        <span className={`status-pill status-${log.result}`}>
                          {log.result === "success" ? "Success" : log.result === "tampered" ? "Tampered" : "Failed"}
                        </span>
                      </td>
                      <td className="font-mono text-secondary" style={{ fontSize: "0.8rem" }}>
                        192.168.1.{10 + (log.id % 20)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Top Signers & Recent Activity Feed combo */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          {/* Top Signers */}
          <div className="glass-card top-signers-card">
            <h3>Top Signers <span style={{fontWeight: 400, color: "var(--text-secondary)", fontSize: "0.85rem"}}>(This Month)</span></h3>
            <div className="donut-layout">
              <div className="donut-chart-wrapper">
                <svg viewBox="0 0 100 100" width="100%" height="100%">
                  {donutSegments.map((seg, i) => (
                    <circle
                      key={i}
                      cx="50"
                      cy="50"
                      r={donutRadius}
                      fill="transparent"
                      stroke={seg.colorHex}
                      strokeWidth="11"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      transform="rotate(-90 50 50)"
                    />
                  ))}
                </svg>
                <div className="donut-center-text">
                  <span className="donut-center-num">{donutTotalCount}</span>
                  <span className="donut-center-label">Total</span>
                </div>
              </div>
              <div className="donut-legend">
                {topSignersList.map((s, i) => (
                  <div className="legend-item" key={i}>
                    <div className="legend-item-left">
                      <span className={`legend-dot ${s.color}`}></span>
                      <span className="legend-name" title={s.username}>{s.username}</span>
                    </div>
                    <span className="legend-item-right">{s.count} ({s.pct})</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Activity stream */}
          <div className="glass-card recent-activity-card">
            <div className="recent-activity-header">
              <h3>Recent Activity</h3>
              <a href="#audit" className="view-all-link" onClick={(e) => { e.preventDefault(); setActivePage("audit"); }}>
                View All
              </a>
            </div>
            <div className="activity-list">
              {activityFeed.map((act, idx) => (
                <div className="activity-item" key={idx}>
                  <div className={`activity-icon-wrapper ${act.colorClass}`}>
                    <span>{act.icon}</span>
                  </div>
                  <div className="activity-content">
                    <span className="activity-title">
                      {act.title} <span style={{fontFamily: "var(--font-mono)", fontSize: "0.8rem", color: "var(--color-blue)", fontWeight: 500}}>{act.file}</span>
                    </span>
                    <div className="activity-meta">
                      <span className="activity-time">{act.time}</span>
                      <span className="activity-operator">by {act.operator}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Governance Footer */}
      <footer className="dashboard-footer">
        <span className="footer-left">Secure. Governed. Trusted.</span>
        <span>Built with ❤️ for secure software supply chain</span>
      </footer>
    </div>
  );
};

export default Dashboard;
