import React, { useState, useRef } from "react";
import api from "./api";
import RoleGuard from "./RoleGuard";

const UploadSign = () => {
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(null);
  const fileInputRef = useRef(null);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const validateAndSetFile = (selectedFile) => {
    setError("");
    setResult(null);
    const ext = selectedFile.name.split(".").pop().toLowerCase();
    const allowed = ["exe", "dll", "msi", "ps1"];
    
    if (!allowed.includes(ext)) {
      setError(`Invalid file format: .${ext}. Only .exe, .dll, .msi, and .ps1 files are allowed.`);
      setFile(null);
      return;
    }
    
    if (selectedFile.size > 500 * 1024 * 1024) {
      setError("File exceeds maximum allowed size (500 MB).");
      setFile(null);
      return;
    }

    setFile(selectedFile);
  };

  const triggerInputClick = () => {
    fileInputRef.current.click();
  };

  const handleSign = async () => {
    if (!file) return;
    setError("");
    setErrorStatus(null);
    setLoading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      // Use responseType arraybuffer/blob to download binary files
      const response = await api.post("/sign", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        responseType: "blob",
      });

      // Extract hashes from response headers
      const hashBefore = response.headers["x-file-hash-before"];
      const hashAfter = response.headers["x-file-hash-after"];
      const signStatus = response.headers["x-signing-result"];

      // Parse filename from Content-Disposition header
      const disposition = response.headers["content-disposition"];
      let downloadedFilename = "";
      if (disposition && disposition.indexOf("attachment") !== -1) {
        const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
        const matches = filenameRegex.exec(disposition);
        if (matches != null && matches[1]) {
          downloadedFilename = matches[1].replace(/['"]/g, "");
        }
      }

      // Fallback filename construct if not present in Content-Disposition
      if (!downloadedFilename) {
        const lastDot = file.name.lastIndexOf(".");
        if (lastDot !== -1) {
          const stem = file.name.substring(0, lastDot);
          const ext = file.name.substring(lastDot);
          downloadedFilename = `${stem}_signed${ext}`;
        } else {
          downloadedFilename = `${file.name}_signed`;
        }
      }

      // Setup file download URL
      const blob = new Blob([response.data], { type: file.type || "application/octet-stream" });
      const downloadUrl = window.URL.createObjectURL(blob);

      setResult({
        filename: downloadedFilename,
        hashBefore,
        hashAfter,
        status: signStatus,
        downloadUrl,
      });

      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: "📝",
          title: "File Signed Successfully",
          description: `Successfully signed '${file.name}'.`
        }
      }));
    } catch (err) {
      if (err.response) {
        setErrorStatus(err.response.status);
      }
      // Blobs mask standard error JSON payloads, we need to read it asynchronously if error is JSON
      if (err.response && err.response.data instanceof Blob) {
        const errorText = await err.response.data.text();
        try {
          const errorJson = JSON.parse(errorText);
          setError(errorJson.detail || "File signing failed.");
        } catch {
          setError("Signing failed: Internal server error.");
        }
      } else {
        setError(err.message || "Failed to sign file due to a network connection error.");
      }
    } finally {
      setLoading(false);
    }
  };

  const clearState = () => {
    setFile(null);
    setResult(null);
    setError("");
    setErrorStatus(null);
  };

  const handleDownload = () => {
    if (!result) return;
    const link = document.createElement("a");
    link.href = result.downloadUrl;
    link.download = result.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <RoleGuard allowedRoles={["Admin", "Signer"]} fallback={true}>
      <div className="upload-view fade-in">
        <div className="glass-card header-banner-card">
          <h2>Digital Code-Signing Console</h2>
          <p className="text-secondary">
            Upload executables (.exe, .dll, .msi) or scripts (.ps1) to apply the organization's verified signature.
          </p>
        </div>

        <div className="upload-layout">
          {/* File Dropzone Card */}
          <div className="glass-card dropzone-card">
            <h3>Binary Uploader</h3>
            
            <div
              className={`dropzone ${dragActive ? "active" : ""} ${file ? "has-file" : ""}`}
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={!file ? triggerInputClick : undefined}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="file-input"
                onChange={handleChange}
                accept=".exe,.dll,.msi,.ps1"
              />
              
              {!file ? (
                <div className="dropzone-prompt">
                  <span className="upload-icon">📥</span>
                  <p>Drag and drop your file here, or <strong className="text-cyan">browse</strong></p>
                  <span className="file-hint text-secondary">Supports .exe, .dll, .msi, and .ps1 (Max 500 MB)</span>
                </div>
              ) : (
                <div className="dropzone-file-details">
                  <span className="file-type-icon">
                    {file.name.endsWith(".ps1") ? "📄" : "⚙️"}
                  </span>
                  <h4 className="file-name">{file.name}</h4>
                  <span className="file-size font-mono">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                  {!loading && !result && (
                    <button className="btn-remove" onClick={clearState}>
                      Remove File
                    </button>
                  )}
                </div>
              )}
            </div>

            {error && (
              errorStatus === 422 || errorStatus === 503 ? (
                <div className="alert-security-block mt-4" style={{ display: "flex", gap: "1rem", alignItems: "flex-start" }}>
                  <span className="alert-icon">🛡️</span>
                  <div className="alert-content text-left">
                    <strong>{errorStatus === 422 ? "SECURITY ALERT: Malware Blocked" : "SECURITY ALERT: Scanner Offline"}</strong>
                    <span style={{ fontSize: "0.85rem", opacity: 0.95 }}>{error}</span>
                  </div>
                </div>
              ) : (
                <div className="alert-box alert-danger mt-4">{error}</div>
              )
            )}

            {file && !result && (
              <button
                className="btn btn-primary btn-block glow-button mt-4"
                onClick={handleSign}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <span className="spinner mr-2"></span>
                    Hashing & Embedding Signature...
                  </>
                ) : (
                  "Apply Signature"
                )}
              </button>
            )}
          </div>

          {/* Verification Results Panel */}
          {result && (
            <div className="glass-card results-card fade-in">
              <div className="results-header text-center">
                <span className="success-check">✓</span>
                <h3 className="glow-text-success">Signing Completed</h3>
                <p className="text-secondary">Authenticode signature injected successfully</p>
              </div>

              <div className="hashes-display">
                <div className="hash-group">
                  <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span>Pre-Sign SHA-256 Hash</span>
                    <span className="scanned-clean-badge" title="ClamAV pre-signing check passed">
                      🛡️ Scanned clean
                    </span>
                  </label>
                  <span className="hash-value font-mono" title={result.hashBefore}>
                    {result.hashBefore}
                  </span>
                </div>
                <div className="hash-group mt-3">
                  <label>Post-Sign SHA-256 Hash</label>
                  <span className="hash-value font-mono text-cyan" title={result.hashAfter}>
                    {result.hashAfter}
                  </span>
                </div>
              </div>

              <div className="results-actions mt-4">
                <button
                  onClick={handleDownload}
                  className="btn btn-success btn-block glow-button-success text-center"
                >
                  Download Signed File
                </button>
                <button className="btn btn-secondary btn-block mt-3" onClick={clearState}>
                  Sign Another File
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </RoleGuard>
  );
};

export default UploadSign;
