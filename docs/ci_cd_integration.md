# CI/CD Pipeline Code-Signing Integration Guide

This guide documents how to programmatically integrate your automated build systems (GitHub Actions, Jenkins, GitLab CI, Azure Pipelines) with the Governed Code-Signing Platform.

---

## 1. Authentication
All automated pipeline requests are authenticated using a long-lived private API key transmitted in the HTTP headers:
- Header Name: `X-API-Key`
- Header Value: Your user-specific API key (available in the platform profile) or the default organization pipeline key.

> [!CAUTION]
> Treat the API key as a password. Store it as a secret in your CI/CD settings (e.g., GitHub Secrets, Jenkins Credentials) rather than hardcoding it in scripts.

---

## 2. API Endpoint
- **URL**: `http://<server-ip>:8000/api/v1/sign`
- **Method**: `POST`
- **Content-Type**: `multipart/form-data`
- **Request Parameters**:
  - `file`: The binary payload (`.exe`, `.dll`, `.msi`, `.ps1`) to sign.

---

## 3. Integration Examples

### Example A: Bash / curl (Linux / macOS Runners)
```bash
# Upload, sign, and download the signed executable
curl -X POST "http://localhost:8000/api/v1/sign" \
  -H "X-API-Key: admin-key-777" \
  -F "file=@bin/Release/app.exe" \
  -o bin/Release/app_signed.exe --fail

# Verify the cryptographic output headers printed by curl in a separate call
# Or parse header outputs to log hashes:
curl -I -X POST "http://localhost:8000/api/v1/sign" \
  -H "X-API-Key: admin-key-777" \
  -F "file=@bin/Release/app.exe"
```

### Example B: PowerShell (Windows Runners)
```powershell
$apiKey = "admin-key-777"
$serverUrl = "http://localhost:8000/api/v1/sign"
$inputFile = ".\bin\app.exe"
$outputFile = ".\bin\app_signed.exe"

# Formulate multipart upload content
$fileBytes = [System.IO.File]::ReadAllBytes($inputFile)
$fileEnc = [System.Text.Encoding]::GetEncoding("iso-8859-1").GetString($fileBytes)
$boundary = [System.Guid]::NewGuid().ToString()

$LF = "`r`n"
$bodyLines = (
    "--$boundary",
    "Content-Disposition: form-data; name=`"file`"; filename=`"$(Split-Path $inputFile -Leaf)`"",
    "Content-Type: application/octet-stream",
    "",
    $fileEnc,
    "--$boundary--"
) -join $LF

$headers = @{
    "X-API-Key" = $apiKey
    "Content-Type" = "multipart/form-data; boundary=$boundary"
}

# Execute request
$response = Invoke-RestMethod -Uri $serverUrl -Method Post -Headers $headers -Body $bodyLines -ResponseHeadersVariable respHeaders

# Save signed file
[System.IO.File]::WriteAllBytes($outputFile, [System.Text.Encoding]::GetEncoding("iso-8859-1").GetBytes($response))

# Output hashes computed by server
Write-Host "Pre-Sign SHA-256: $($respHeaders['X-File-Hash-Before'])"
Write-Host "Post-Sign SHA-256: $($respHeaders['X-File-Hash-After'])"
Write-Host "Signing Result: $($respHeaders['X-Signing-Result'])"
```

### Example C: GitHub Actions Workflow Step
```yaml
- name: Code Signing Binary
  env:
    SIGNING_API_KEY: ${{ secrets.SIGNING_PLATFORM_KEY }}
  run: |
    curl -X POST "http://signing-server.internal.org:8000/api/v1/sign" \
      -H "X-API-Key: $SIGNING_API_KEY" \
      -F "file=@build/dist/installer.msi" \
      -o build/dist/installer.msi --fail
```

---

## 4. Returned Metadata Headers
When the signing operation succeeds, the server returns the signed binary file directly and attaches the following metadata headers to the HTTP response:

| Header Name | Description |
| :--- | :--- |
| `X-File-Hash-Before` | SHA-256 hash of the binary *prior* to signing. |
| `X-File-Hash-After` | SHA-256 hash of the binary *after* signing. |
| `X-Signing-Result` | Indicates operation outcome (`success`). |
| `Content-Disposition` | Standard header indicating filename for attachment download. |
