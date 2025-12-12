# Long-Running Download Architecture (Challenge 2)

This file consolidates the entire architecture into a GitHub‑renderable **architecture.md** using fully valid **Mermaid diagrams**.

---

# 1. Overview

This document describes the architecture for handling long-running download operations using a **Polling Pattern** with a worker queue.

---

# 2. High-Level Architecture Diagram (Mermaid)

```mermaid
flowchart LR
    classDef box fill=#f8f8f8,stroke=#666,stroke-width=1px,rx=6,ry=6

    C[Client (React)]:::box
    RP[Reverse Proxy<br/>(Cloudflare / nginx)]:::box
    API[API Server<br/>(Hono / Node.js)]:::box
    Q[Redis + BullMQ<br/>• Job Queue<br/>• Status Storage<br/>• Progress]:::box
    W[Worker Process<br/>• Process Files<br/>• Update Progress<br/>• Upload to S3]:::box
    S3[RustFS (S3)<br/>• Store Files<br/>• Presigned URLs]:::box

    C -- "1. POST /v1/download/initiate" --> RP
    RP --> API

    C -- "2. Poll every 2s: GET /v1/download/status/:jobId" --> RP
    RP --> API

    API -- "Enqueue job" --> Q
    Q -- "Workers pull jobs" --> W
    W -- "Upload output" --> S3

    C -- "Direct download via presigned URL" --> S3
```

---

# 3. API Workflow (Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    participant C as Client (React)
    participant API as API Server
    participant Q as Redis + BullMQ
    participant W as Worker
    participant S3 as RustFS (S3)

    C->>API: POST /v1/download/initiate
    API->>Q: Add job to queue
    API-->>C: 202 Accepted { jobId }

    loop every 2 seconds
        C->>API: GET /v1/download/status/:jobId
        API-->>C: Job state + progress
    end

    Q->>W: Dispatch Job
    W->>W: Process files
    W->>S3: Upload result
    W-->>API: Final job state stored

    C->>API: GET /v1/download/:jobId
    API-->>C: Presigned S3 URL
    C->>S3: Download file directly
```

---

# 4. Job Lifecycle (Mermaid State Diagram)

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing
    processing --> completed
    processing --> failed
    failed --> retry
    retry --> processing
    failed --> [*]
    completed --> [*]
```

---

# 5. Worker Progress Stages

```mermaid
flowchart TD
    classDef stage fill=#eef,stroke=#333,stroke-width=1px,rx=6,ry=6

    S1[5% - Initializing]:::stage
    S2[10-60% - Processing data]:::stage
    S3[70% - Generating file content]:::stage
    S4[80% - Uploading to S3]:::stage
    S5[90% - Generating presigned URL]:::stage
    S6[100% - Completed]:::stage

    S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

---

# 6. Retry Logic (Mermaid)

```mermaid
flowchart TD
    classDef box fill=#f8f8f8,stroke=#666,stroke-width=1px,rx=6,ry=6

    start([Start Job]):::box
    netErr[[Network Error<br/>ETIMEDOUT / ECONNRESET]]:::box
    fatalErr[[Fatal Error<br/>Invalid file data]]:::box
    retry((Retry Attempt)):::box
    fail([Job Failed]):::box
    success([Job Completed]):::box

    start --> netErr
    netErr --> retry
    retry --> start

    start --> fatalErr
    fatalErr --> fail

    start --> success
```

---

# 7. Presigned URL Flow

```mermaid
sequenceDiagram
    autonumber
    participant W as Worker
    participant S3 as RustFS (S3)
    participant API as API Server
    participant C as Client

    W->>S3: Upload file
    W->>API: Generate presigned URL
    API-->>W: URL

    C->>API: GET /download/:jobId
    API-->>C: { downloadUrl }
    C->>S3: Direct file download
```

---

# 8. System Scaling Diagram

```mermaid
flowchart LR
    A1[API Server Instance 1]:::box
    A2[API Server Instance 2]:::box
    A3[API Server Instance 3]:::box

    W1[Worker Instance 1<br/>Concurrency: 5]:::box
    W2[Worker Instance 2<br/>Concurrency: 5]:::box

    Q[(Redis + BullMQ)]:::box

    A1 --> Q
    A2 --> Q
    A3 --> Q

    Q --> W1
    Q --> W2
```

---

# 9. Summary

* Fully supports long-running tasks without proxy timeouts
* Polling pattern keeps system simple & compatible
* Background workers ensure scalable processing
* Presigned URLs allow high-performance downloads
* Redis + BullMQ provide retries, durability, and progress storage
* Architecture fully supports horizontal scaling

---

This completes the **architecture.md** with all Mermaid diagrams included.
