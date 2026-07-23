import React, { useState, useRef } from "react";
import api from "./api";

const Verify = () => {
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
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
      setError(`Unsupported verification format: .${ext}. Try .exe, .dll, .msi, or .ps1.`);
      setFile(null);
      return;
    }

    setFile(selectedFile);
  };

  const triggerInputClick = () => {
    fileInputRef.current.click();
  };

  const handleVerify = async () => {
    if (!file) return;
    setError("");
    setLoading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await api.post("/verify", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      setResult(response.data);
      
      const { verified, reason } = response.data;
      const isTampered = reason.toLowerCase().includes("tampered") || reason.toLowerCase().includes("mismatch");
      
      window.dispatchEvent(new CustomEvent("app-notification", {
        detail: {
          icon: verified ? "🛡️" : (isTampered ? "🚨" : "❌"),
          title: verified ? "File Verification Successful" : (isTampered ? "Tampered File Detected" : "File Verification Failed"),
          description: verified 
            ? `Signature for '${file.name}' verified successfully.` 
            : (isTampered ? `CRITICAL: Signature tampering check failed for '${file.name}'!` : `Verification failed for '${file.name}': ${reason}`)
        }
      }));
    } catch (err) {
      if (err.response && err.response.data) {
        setError(err.response.data.detail || "Verification failed.");
      } else {
        setError("Network error. Verify server is online.");
      }
    } finally {
      setLoading(false);
    }
  };

  const clearState = () => {
    setFile(null);
    setResult(null);
    setError("");
  };

  return (
    <div className="verify-view fade-in">
      <div className="glass-card header-banner-card">
        <h2>Signature Verification Engine</h2>
        <p className="text-secondary">
          Analyze signed executables or scripts to check for tampering, inspect signature certificates, and verify cryptographical integrity.
        </p>
      </div>

      <div className="upload-layout">
        {/* Dropzone Card */}
        <div className="glass-card dropzone-card">
          <h3>Integrity Inspector</h3>
          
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
                <span className="upload-icon">🔍</span>
                <p>Drag and drop a file to verify, or <strong className="text-cyan">browse</strong></p>
                <span className="file-hint text-secondary">Accepts signed .exe, .dll, .msi, and .ps1 files</span>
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

          {error && <div className="alert-box alert-danger mt-4">{error}</div>}

          {file && !result && (
            <button
              className="btn btn-primary btn-block glow-button mt-4"
              onClick={handleVerify}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner mr-2"></span>
                  Validating Cryptographic Signatures...
                </>
              ) : (
                "Verify File Integrity"
              )}
            </button>
          )}
        </div>

        {/* Verification Result Card */}
        {result && (
          <div className="glass-card results-card fade-in">
            {result.verified ? (
              <div className="verification-status-display success text-center">
                <div className="result-indicator-icon verified">🔒</div>
                <h3 className="glow-text-success">Verification Success</h3>
                <div className="alert-box alert-success mt-3 text-left">
                  <strong>Signature Verified:</strong> {result.reason}
                </div>
              </div>
            ) : (
              <div className="verification-status-display danger text-center">
                <div className="result-indicator-icon tampered pulse-text">🚨</div>
                <h3 className="glow-text-error pulse-text">Tampering Detected</h3>
                <div className="alert-box alert-danger mt-3 text-left">
                  <strong>Verification Warning:</strong> {result.reason}
                </div>
              </div>
            )}

            <div className="hashes-display mt-4">
              <div className="hash-group">
                <label>Analyzed File SHA-256 Hash</label>
                <span className="hash-value font-mono" title={result.hash}>
                  {result.hash}
                </span>
              </div>
              <div className="hash-group mt-3">
                <label>Operation Outcome</label>
                <span className={`status-pill status-${result.result} inline-block font-bold`}>
                  {result.result.toUpperCase()}
                </span>
              </div>
            </div>

            <button className="btn btn-secondary btn-block mt-4" onClick={clearState}>
              Verify Another File
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Verify;
