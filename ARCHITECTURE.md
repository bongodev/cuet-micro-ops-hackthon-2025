# Long-Running Download Architecture (Challenge 2)

## Overview

This document describes the architecture for handling long-running download operations using a **Polling Pattern** with a job queue system. This approach solves the problem of reverse proxy timeouts (Cloudflare's 100s limit, nginx default timeouts) and provides better user experience with progress tracking.

## Architecture Choice: Polling Pattern

### Why Polling Pattern?

1. **Proxy Compatibility**: Works behind any reverse proxy (Cloudflare, nginx, AWS ALB) without special configuration
2. **Simplicity**: No persistent connections or complex WebSocket infrastructure needed
3. **Resilience**: Client can disconnect and reconnect - job continues server-side
4. **Scalability**: Easy to scale horizontally with stateless API servers
5. **Browser Compatibility**: Works in all browsers without special protocols

### Trade-offs

- **Latency**: 2-second polling interval means up to 2s delay in UI updates
- **Network Overhead**: Regular polling creates more HTTP requests
- **Alternative**: WebSockets would provide real-time updates but requires persistent connections and special proxy configuration

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         POLLING PATTERN ARCHITECTURE                     │
└─────────────────────────────────────────────────────────────────────────┘

  ┌──────────────┐              ┌──────────────────────┐
  │              │              │  Reverse Proxy       │
  │   Client     │◄────────────►│  (Cloudflare/nginx)  │
  │   (React)    │              │                      │
  │              │              │  - Quick responses   │
  └──────────────┘              │  - No long timeouts  │
        │                       └──────────┬───────────┘
        │                                  │
        │ 1. POST /v1/download/initiate   │
        │    Returns: {jobId}              │
        │                                  ▼
        │                       ┌─────────────────────┐
        │                       │   API Server        │
        │                       │   (Hono/Node.js)    │
        │                       │                     │
        │ 2. Poll every 2s     │  - Creates jobs     │
        │    GET /v1/download/  │  - Returns status   │
        │        status/:jobId  │  - Generates URLs   │
        │                       └──────────┬──────────┘
        │                                  │
        │                                  │ Enqueue job
        │                                  ▼
        │                       ┌─────────────────────┐
        │                       │   Redis + BullMQ    │
        │                       │                     │
        │                       │  - Job queue        │
        │                       │  - Status storage   │
        │                       │  - Progress data    │
        │                       └──────────┬──────────┘
        │                                  │
        │                                  │ Pull jobs
        │                                  ▼
        │                       ┌─────────────────────┐
        │                       │   Worker Process    │
        │                       │   (Background)      │
        │                       │                     │
        │                       │  - Process files    │
        │                       │  - Update progress  │
        │                       │  - Upload to S3     │
        │                       └──────────┬──────────┘
        │                                  │
        │                                  │ Upload
        │                                  ▼
        │                       ┌─────────────────────┐
        │                       │   RustFS (S3)       │
        │                       │                     │
        │                       │  - Store files      │
        │                       │  - Presigned URLs   │
        └──────────────────────►└─────────────────────┘
                Direct download
                (presigned URL)
```

## API Contract & Endpoints

### 1. Initiate Download Job

**Endpoint**: `POST /v1/download/initiate`

**Request**:
```json
{
  "file_ids": [70000, 80000, 90000]
}
```

**Response** (202 Accepted):
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "queued",
  "totalFileIds": 3
}
```

**Behavior**:
- Returns immediately (< 100ms)
- Creates job in Redis queue
- Returns unique `jobId` for tracking

### 2. Check Job Status

**Endpoint**: `GET /v1/download/status/:jobId`

**Response** (200 OK):
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "state": "processing",
  "progress": 65,
  "fileId": 70000
}
```

**States**:
- `pending`: Job queued, not started yet
- `processing`: Worker is processing the job
- `completed`: Job finished successfully
- `failed`: Job failed with error

**Response when completed**:
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "state": "completed",
  "progress": 100,
  "fileId": 70000,
  "downloadUrl": "https://rustfs:9000/downloads/70000.zip?X-Amz-...",
  "size": 1048576
}
```

**Response when failed**:
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "state": "failed",
  "fileId": 70000,
  "error": "S3 upload failed: Connection timeout"
}
```

### 3. Download File

**Endpoint**: `GET /v1/download/:jobId`

**Response** (200 OK) - When completed:
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "downloadUrl": "https://rustfs:9000/downloads/70000.zip?X-Amz-..."
}
```

**Response** (202 Accepted) - Still processing:
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "message": "Job is still processing",
  "state": "processing"
}
```

**Response** (404 Not Found) - Job failed or not found:
```json
{
  "error": "Download Failed",
  "message": "Download job failed",
  "requestId": "req_123"
}
```

## Job Queue & Worker Implementation

### Technology: BullMQ + Redis

**Why BullMQ?**
- Built on Redis for persistence and reliability
- Automatic retry with exponential backoff
- Progress tracking built-in
- Job prioritization and rate limiting
- Production-ready with monitoring

### Queue Configuration

```typescript
{
  attempts: 3,              // Retry failed jobs up to 3 times
  backoff: {
    type: "exponential",
    delay: 2000             // Start with 2s, then 4s, then 8s
  },
  removeOnComplete: {
    age: 3600,              // Keep for 1 hour
    count: 1000             // Max 1000 completed jobs
  },
  removeOnFail: {
    age: 86400              // Keep failed jobs for 24 hours
  }
}
```

### Worker Implementation

**Location**: `src/worker.ts`

**Key Features**:
1. **Idempotency**: Uses job UUID to prevent duplicate processing
2. **Progress Updates**: Reports progress at stages: 5%, 10-60%, 70%, 80%, 90%, 100%
3. **Simulated Delay**: Mimics real file processing (10-200 seconds configurable)
4. **S3 Upload**: Uploads generated file to RustFS
5. **Presigned URLs**: Generates 1-hour presigned URL for download

**Progress Stages**:
```typescript
5%   - Initializing
10-60% - Processing (with simulated delay)
70%  - Generating file content
80%  - Uploading to S3
90%  - Generating download URL
100% - Completed
```

### Worker Concurrency

```typescript
{
  concurrency: 5,    // Process 5 jobs simultaneously
  limiter: {
    max: 10,         // Max 10 jobs per second
    duration: 1000
  }
}
```

## Status Storage

### Redis Data Structure

**Job Data** (stored by BullMQ):
```
Key: bull:downloads:{jobId}
Value: {
  id: jobId,
  data: { jobId, fileId, timestamp },
  progress: { percent: 65, stage: "Processing" },
  returnvalue: { /* result after completion */ },
  failedReason: "error message",
  state: "active" | "waiting" | "completed" | "failed"
}
TTL: 1 hour (completed), 24 hours (failed)
```

### Job Lifecycle

```
pending → processing → completed ✓
    ↓                      ↓
  failed → retry → failed ✗
```

## Reverse Proxy Configuration

### Cloudflare Configuration

**Problem**: Cloudflare times out requests after 100 seconds

**Solution**: Use polling pattern - all requests return in < 5 seconds

**Cloudflare Settings** (optional optimizations):
```
- Cache Level: Bypass for API routes
- Browser Cache TTL: Respect Existing Headers
- Always Use HTTPS: On
```

**No special configuration needed** - polling pattern works out of the box!

### Nginx Configuration

**Location**: `/etc/nginx/sites-available/delineate`

```nginx
upstream delineate_api {
    server localhost:3000;
    keepalive 64;
}

server {
    listen 80;
    server_name api.example.com;

    location /v1/ {
        proxy_pass http://delineate_api;
        
        # Standard timeouts (no need for long timeouts with polling)
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
        
        # Headers
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # Disable buffering for better response times
        proxy_buffering off;
        proxy_request_buffering off;
    }
    
    location /metrics {
        # Prometheus metrics - restrict access
        allow 10.0.0.0/8;  # Internal network only
        deny all;
        
        proxy_pass http://delineate_api;
    }
}
```

**Key Points**:
- Standard 60s timeouts are sufficient (all API calls return quickly)
- No need for long timeout configuration
- Buffering disabled for faster responses
- Metrics endpoint restricted to internal network

### AWS Application Load Balancer

```terraform
resource "aws_lb_target_group" "delineate_api" {
  name     = "delineate-api-tg"
  port     = 3000
  protocol = "HTTP"
  vpc_id   = aws_vpc.main.id

  health_check {
    path                = "/health"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  deregistration_delay = 30

  # Standard timeouts work fine with polling pattern
  stickiness {
    type            = "lb_cookie"
    cookie_duration = 86400
    enabled         = false
  }
}
```

## Frontend (React/Next.js) Integration

### Download Flow Implementation

```typescript
import { useState, useEffect } from 'react';

interface JobStatus {
  jobId: string;
  state: 'pending' | 'processing' | 'completed' | 'failed';
  progress?: number;
  downloadUrl?: string;
  error?: string;
}

export function useDownloadJob(fileIds: number[]) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const initiateDownload = async () => {
    try {
      // Step 1: Initiate download
      const response = await fetch('/v1/download/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_ids: fileIds }),
      });
      
      if (!response.ok) throw new Error('Failed to initiate download');
      
      const data = await response.json();
      setStatus({ jobId: data.jobId, state: 'pending' });
      
      // Step 2: Start polling
      pollStatus(data.jobId);
    } catch (err) {
      setError(err.message);
    }
  };

  const pollStatus = async (jobId: string) => {
    const pollInterval = setInterval(async () => {
      try {
        const response = await fetch(`/v1/download/status/${jobId}`);
        
        if (!response.ok) {
          clearInterval(pollInterval);
          setError('Job not found');
          return;
        }
        
        const data: JobStatus = await response.json();
        setStatus(data);
        
        // Stop polling when done
        if (data.state === 'completed' || data.state === 'failed') {
          clearInterval(pollInterval);
        }
      } catch (err) {
        clearInterval(pollInterval);
        setError(err.message);
      }
    }, 2000); // Poll every 2 seconds

    // Cleanup on unmount
    return () => clearInterval(pollInterval);
  };

  return { status, error, initiateDownload };
}
```

### UI Component Example

```tsx
export function DownloadButton({ fileIds }: { fileIds: number[] }) {
  const { status, error, initiateDownload } = useDownloadJob(fileIds);

  return (
    <div className="download-widget">
      {!status && (
        <button onClick={initiateDownload}>
          Download Files
        </button>
      )}

      {status && (
        <div className="progress-card">
          <div className="status">Status: {status.state}</div>
          
          {status.progress && (
            <div className="progress-bar">
              <div 
                className="progress-fill" 
                style={{ width: `${status.progress}%` }}
              />
              <span>{status.progress}%</span>
            </div>
          )}

          {status.state === 'completed' && status.downloadUrl && (
            <a 
              href={status.downloadUrl} 
              download 
              className="download-link"
            >
              Download File
            </a>
          )}

          {status.state === 'failed' && (
            <div className="error">
              Error: {status.error}
              <button onClick={() => initiateDownload()}>
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {error && <div className="error">{error}</div>}
    </div>
  );
}
```

### Retry & Error Handling

**Network Errors**:
```typescript
const pollWithRetry = async (jobId: string, retries = 3) => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(`/v1/download/status/${jobId}`);
      return await response.json();
    } catch (err) {
      if (i === retries - 1) throw err;
      await sleep(Math.pow(2, i) * 1000); // Exponential backoff
    }
  }
};
```

**User Closes Tab**:
- Job continues processing server-side
- User can return anytime and check status with the same `jobId`
- Store `jobId` in localStorage for persistence:

```typescript
useEffect(() => {
  if (status?.jobId) {
    localStorage.setItem('currentDownloadJob', status.jobId);
  }
}, [status?.jobId]);

// On mount, resume if job exists
useEffect(() => {
  const savedJobId = localStorage.getItem('currentDownloadJob');
  if (savedJobId) {
    pollStatus(savedJobId);
  }
}, []);
```

## Error Handling & Retries

### Worker Retry Policy

**BullMQ Configuration**:
```typescript
{
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000  // 2s, 4s, 8s
  }
}
```

**Retry Scenarios**:
1. **S3 Upload Failed**: Retry with exponential backoff
2. **Network Timeout**: Retry up to 3 times
3. **Invalid File Data**: Fail immediately (no retry)

**Implementation**:
```typescript
const processJob = async (job: Job) => {
  try {
    // Process download
    await uploadToS3(data);
  } catch (error) {
    // Determine if retryable
    if (error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT') {
      throw error; // Will trigger retry
    } else {
      job.discard(); // Don't retry
      throw error;
    }
  }
};
```

### API Error Codes

| Status | Meaning | Client Action |
|--------|---------|---------------|
| 202 | Job accepted | Poll for status |
| 200 | Status retrieved | Display to user |
| 404 | Job not found | Show error, allow retry |
| 500 | Server error | Retry with backoff |
| 503 | Service unavailable | Show maintenance message |

### Client-Side Error Handling

```typescript
const handleApiError = async (response: Response) => {
  if (response.status === 404) {
    return { error: 'Job not found. Please start a new download.' };
  }
  
  if (response.status === 503) {
    return { error: 'Service temporarily unavailable. Please try again.' };
  }
  
  if (response.status >= 500) {
    // Retry server errors
    await sleep(2000);
    return fetch(response.url);
  }
  
  throw new Error('Unexpected error occurred');
};
```

## Presigned URLs

### S3 Presigned URL Generation

**Implementation** (in worker):
```typescript
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { GetObjectCommand } from '@aws-sdk/client-s3';

const generatePresignedUrl = async (s3Key: string): Promise<string> => {
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET_NAME,
    Key: s3Key,
  });

  return await getSignedUrl(s3Client, command, {
    expiresIn: 3600, // 1 hour
  });
};
```

**Benefits**:
- **Direct Download**: Client downloads directly from S3, bypassing API server
- **Security**: Temporary URL expires after 1 hour
- **Scalability**: Reduces load on API servers
- **Performance**: Faster downloads from S3 edge locations

### URL Format

```
https://rustfs:9000/downloads/70000.zip?
  X-Amz-Algorithm=AWS4-HMAC-SHA256&
  X-Amz-Credential=admin%2F20241212%2Fus-east-1%2Fs3%2Faws4_request&
  X-Amz-Date=20241212T120000Z&
  X-Amz-Expires=3600&
  X-Amz-SignedHeaders=host&
  X-Amz-Signature=abc123...
```

**Expiration**: 1 hour (configurable)
**Security**: HMAC-SHA256 signature prevents tampering

## Performance & Scalability

### System Capacity

- **API Server**: Handles 100+ req/s (stateless, horizontally scalable)
- **Worker**: 5 concurrent jobs per worker instance
- **Redis**: 100k+ operations/second
- **RustFS**: High-performance S3 storage

### Horizontal Scaling

```yaml
# docker-compose.yml
services:
  delineate-app:
    deploy:
      replicas: 3  # 3 API server instances
      
  delineate-worker:
    deploy:
      replicas: 2  # 2 worker instances = 10 concurrent jobs
```

### Monitoring & Metrics

**Prometheus Metrics** (exposed at `/metrics`):
```
# Job metrics
download_jobs_total{status="queued"} 150
download_jobs_total{status="completed"} 145
download_jobs_total{status="failed"} 5

# Duration metrics
download_job_duration_seconds_bucket{le="10"} 50
download_job_duration_seconds_bucket{le="30"} 120
download_job_duration_seconds_bucket{le="60"} 145

# HTTP metrics
http_request_duration_seconds{method="GET",route="/v1/download/status/:jobId",status_code="200"} 0.015
```

## Summary

This architecture successfully handles long-running downloads by:

1. ✅ **Avoiding Timeouts**: All HTTP requests complete quickly (< 5s)
2. ✅ **Progress Tracking**: Real-time progress updates via polling
3. ✅ **Resilience**: Jobs continue even if client disconnects
4. ✅ **Scalability**: Horizontal scaling of both API and workers
5. ✅ **Reliability**: Automatic retries with exponential backoff
6. ✅ **Performance**: Direct downloads via presigned URLs
7. ✅ **Monitoring**: Full observability with Prometheus metrics

The polling pattern provides the best balance of simplicity, reliability, and compatibility for this use case.
