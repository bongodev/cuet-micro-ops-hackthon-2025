# GitHub Secrets Configuration

This document lists all the GitHub Secrets required for CI/CD deployment of the CUET Micro-Ops Hackathon 2025 project.

## Required GitHub Secrets

Add these secrets to your repository at: `Settings` → `Secrets and variables` → `Actions` → `New repository secret`

### 1. SSH Deployment

**Secret Name:** `SSH_PRIVATE_KEY`  
**Value:** Contents of `secrets/web-kp.pem` file  
**Description:** SSH private key for deployment to the VM (36.255.71.22)  
**How to get:**
```bash
cat secrets/web-kp.pem
```
Copy the entire content including `-----BEGIN RSA PRIVATE KEY-----` and `-----END RSA PRIVATE KEY-----`

---

### 2. Sentry Error Tracking

**Secret Name:** `SENTRY_DSN`  
**Value:** `https://83be73c8b530ec2e11b49a16a3c75eec@o4510520053334016.ingest.us.sentry.io/4510520055889920`  
**Description:** Sentry DSN for error tracking and monitoring  
**Required by:** Backend API and Frontend

---

### 3. S3/RustFS Configuration

**Secret Name:** `S3_ACCESS_KEY_ID`  
**Value:** `admin`  
**Description:** Access key for RustFS S3-compatible storage

**Secret Name:** `S3_SECRET_ACCESS_KEY`  
**Value:** `admin123`  
**Description:** Secret key for RustFS S3-compatible storage

**Secret Name:** `S3_BUCKET_NAME`  
**Value:** `downloads`  
**Description:** S3 bucket name for storing downloaded files

---

### 4. Redis Configuration

**Secret Name:** `REDIS_URL`  
**Value:** `redis://redis:6379`  
**Description:** Redis connection URL for job queue

---

### 5. Application Configuration

**Secret Name:** `NODE_ENV`  
**Value:** `production`  
**Description:** Node environment (production/development)

**Secret Name:** `PORT`  
**Value:** `3000`  
**Description:** API server port

---

### 6. Observability Configuration

**Secret Name:** `OTEL_EXPORTER_OTLP_ENDPOINT`  
**Value:** `http://delineate-jaeger:4318`  
**Description:** OpenTelemetry exporter endpoint for Jaeger tracing

**Secret Name:** `METRICS_ENABLED`  
**Value:** `true`  
**Description:** Enable Prometheus metrics collection

**Secret Name:** `METRICS_PORT`  
**Value:** `9091`  
**Description:** Prometheus metrics scrape port

---

### 7. Rate Limiting & Timeouts

**Secret Name:** `REQUEST_TIMEOUT_MS`  
**Value:** `30000`  
**Description:** HTTP request timeout in milliseconds

**Secret Name:** `RATE_LIMIT_WINDOW_MS`  
**Value:** `60000`  
**Description:** Rate limit window duration

**Secret Name:** `RATE_LIMIT_MAX_REQUESTS`  
**Value:** `100`  
**Description:** Maximum requests per rate limit window

---

### 8. CORS Configuration

**Secret Name:** `CORS_ORIGINS`  
**Value:** `*`  
**Description:** Allowed CORS origins (comma-separated or * for all)

---

### 9. Download Simulation (Optional)

**Secret Name:** `DOWNLOAD_DELAY_ENABLED`  
**Value:** `true`  
**Description:** Enable simulated download delays

**Secret Name:** `DOWNLOAD_DELAY_MIN_MS`  
**Value:** `10000`  
**Description:** Minimum download delay in milliseconds

**Secret Name:** `DOWNLOAD_DELAY_MAX_MS`  
**Value:** `200000`  
**Description:** Maximum download delay in milliseconds

---

### 10. Frontend Configuration

**Secret Name:** `VITE_API_URL`  
**Value:** `http://36.255.71.22`  
**Description:** API URL for frontend (production VM URL)

**Secret Name:** `VITE_SENTRY_DSN`  
**Value:** `https://83be73c8b530ec2e11b49a16a3c75eec@o4510520053334016.ingest.us.sentry.io/4510520055889920`  
**Description:** Sentry DSN for frontend error tracking

---

## Quick Setup Script

```bash
# Run this script to add all secrets at once using GitHub CLI
gh secret set SSH_PRIVATE_KEY < secrets/web-kp.pem
gh secret set SENTRY_DSN -b"https://83be73c8b530ec2e11b49a16a3c75eec@o4510520053334016.ingest.us.sentry.io/4510520055889920"
gh secret set S3_ACCESS_KEY_ID -b"admin"
gh secret set S3_SECRET_ACCESS_KEY -b"admin123"
gh secret set S3_BUCKET_NAME -b"downloads"
gh secret set REDIS_URL -b"redis://redis:6379"
gh secret set NODE_ENV -b"production"
gh secret set PORT -b"3000"
gh secret set OTEL_EXPORTER_OTLP_ENDPOINT -b"http://delineate-jaeger:4318"
gh secret set METRICS_ENABLED -b"true"
gh secret set METRICS_PORT -b"9091"
gh secret set REQUEST_TIMEOUT_MS -b"30000"
gh secret set RATE_LIMIT_WINDOW_MS -b"60000"
gh secret set RATE_LIMIT_MAX_REQUESTS -b"100"
gh secret set CORS_ORIGINS -b"*"
gh secret set DOWNLOAD_DELAY_ENABLED -b"true"
gh secret set DOWNLOAD_DELAY_MIN_MS -b"10000"
gh secret set DOWNLOAD_DELAY_MAX_MS -b"200000"
gh secret set VITE_API_URL -b"http://36.255.71.22"
gh secret set VITE_SENTRY_DSN -b"https://83be73c8b530ec2e11b49a16a3c75eec@o4510520053334016.ingest.us.sentry.io/4510520055889920"
```

---

## Total Secrets Count

**Total:** 20 secrets

### Critical (Must Have):
- SSH_PRIVATE_KEY
- SENTRY_DSN
- S3_ACCESS_KEY_ID
- S3_SECRET_ACCESS_KEY
- REDIS_URL

### Important (Recommended):
- All others listed above

---

## Verification

After adding secrets, verify them:
```bash
gh secret list
```

You should see all 20 secrets listed.
