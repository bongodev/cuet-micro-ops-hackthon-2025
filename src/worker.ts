/**
 * Background Worker for Download Jobs (Challenge 2)
 *
 * This worker processes download jobs from the Redis queue using BullMQ.
 * It handles file processing, S3 uploads, progress reporting, and retries.
 */

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Worker } from "bullmq";
import type { Job } from "bullmq";
import { z } from "zod";
import { createRedisConnection } from "./queue.ts";
import type {
  DownloadJobData,
  DownloadJobProgress,
  DownloadJobResult,
} from "./queue.ts";

// Helper for optional URL that treats empty string as undefined
const optionalUrl = z
  .string()
  .optional()
  .transform((val) => (val === "" ? undefined : val))
  .pipe(z.url().optional());

// Environment schema for worker
const EnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_ENDPOINT: optionalUrl,
  S3_BUCKET_NAME: z.string().default(""),
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(false),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalUrl,
  // Download delay simulation (in milliseconds)
  DOWNLOAD_DELAY_MIN_MS: z.coerce.number().int().min(0).default(10000),
  DOWNLOAD_DELAY_MAX_MS: z.coerce.number().int().min(0).default(200000),
  DOWNLOAD_DELAY_ENABLED: z.coerce.boolean().default(true),
});

// Parse environment
const env = EnvSchema.parse(process.env);

// S3 Client
const s3Client = new S3Client({
  region: env.S3_REGION,
  ...(env.S3_ENDPOINT && { endpoint: env.S3_ENDPOINT }),
  ...(env.S3_ACCESS_KEY_ID &&
    env.S3_SECRET_ACCESS_KEY && {
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    }),
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
});

// Sanitize S3 key - prevent path traversal
const sanitizeS3Key = (fileId: number): string => {
  const sanitizedId = Math.floor(Math.abs(fileId));
  return `downloads/${String(sanitizedId)}.zip`;
};

// Random delay helper for simulating long-running downloads
const getRandomDelay = (): number => {
  if (!env.DOWNLOAD_DELAY_ENABLED) return 0;
  const min = env.DOWNLOAD_DELAY_MIN_MS;
  const max = env.DOWNLOAD_DELAY_MAX_MS;
  return Math.floor(Math.random() * (max - min + 1)) + min;
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// Generate mock file content
const generateMockFileContent = (fileId: number): Buffer => {
  const content = `Mock download file for ID: ${String(fileId)}\nGenerated at: ${new Date().toISOString()}\n`;
  const size = Math.floor(Math.random() * 10000) + 1000; // Random size between 1KB and 11KB
  return Buffer.concat([
    Buffer.from(content),
    Buffer.alloc(size, "0"), // Pad with zeros
  ]);
};

// Process download job
const processDownloadJob = async (
  job: Job<DownloadJobData>,
): Promise<DownloadJobResult> => {
  const { jobId, fileId } = job.data;
  const startTime = Date.now();

  console.log(`[Worker] Starting job ${jobId} for file_id=${String(fileId)}`);

  try {
    // Stage 1: Initialization (5%)
    await job.updateProgress({
      percent: 5,
      stage: "Initializing",
    } as DownloadJobProgress);

    // Stage 2: Processing with simulated delay (10%-60%)
    const delayMs = getRandomDelay();
    const delaySec = (delayMs / 1000).toFixed(1);
    console.log(`[Worker] Job ${jobId}: Processing delay=${delaySec}s`);

    // Simulate processing with progress updates
    const steps = 10;
    const delayPerStep = delayMs / steps;

    for (let i = 0; i < steps; i++) {
      await sleep(delayPerStep);
      const progressPercent = 10 + Math.floor((i / steps) * 50);
      await job.updateProgress({
        percent: progressPercent,
        stage: "Processing",
      } as DownloadJobProgress);
    }

    // Stage 3: Generating file content (70%)
    await job.updateProgress({
      percent: 70,
      stage: "Generating file",
    } as DownloadJobProgress);

    const fileContent = generateMockFileContent(fileId);
    const s3Key = sanitizeS3Key(fileId);

    // Stage 4: Uploading to S3 (80%)
    await job.updateProgress({
      percent: 80,
      stage: "Uploading to S3",
    } as DownloadJobProgress);

    await s3Client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET_NAME,
        Key: s3Key,
        Body: fileContent,
        ContentType: "application/zip",
        Metadata: {
          fileId: String(fileId),
          jobId: jobId,
          generatedAt: new Date().toISOString(),
        },
      }),
    );

    // Stage 5: Generating presigned URL (90%)
    await job.updateProgress({
      percent: 90,
      stage: "Generating download URL",
    } as DownloadJobProgress);

    // Generate presigned URL for direct download (valid for 1 hour)
    const downloadUrl = await getSignedUrl(
      s3Client,
      new PutObjectCommand({
        Bucket: env.S3_BUCKET_NAME,
        Key: s3Key,
      }),
      { expiresIn: 3600 },
    );

    // Stage 6: Complete (100%)
    await job.updateProgress({
      percent: 100,
      stage: "Completed",
    } as DownloadJobProgress);

    const processingTimeMs = Date.now() - startTime;
    console.log(
      `[Worker] Job ${jobId} completed: file_id=${String(fileId)}, time=${String(processingTimeMs)}ms, size=${String(fileContent.length)} bytes`,
    );

    return {
      jobId,
      fileId,
      status: "completed",
      s3Key,
      size: fileContent.length,
      downloadUrl,
      processingTimeMs,
    };
  } catch (error: unknown) {
    const processingTimeMs = Date.now() - startTime;
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    console.error(`[Worker] Job ${jobId} failed:`, errorMessage);

    return {
      jobId,
      fileId,
      status: "failed",
      error: errorMessage,
      processingTimeMs,
    };
  }
};

// Create and start worker
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
const connection = createRedisConnection(env.REDIS_URL);

const worker = new Worker<DownloadJobData, DownloadJobResult>(
  "downloads",
  processDownloadJob,
  {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    connection,
    concurrency: 5, // Process up to 5 jobs concurrently
    limiter: {
      max: 10, // Max 10 jobs
      duration: 1000, // Per second
    },
  },
);

// Worker event handlers
worker.on("completed", (job) => {
  console.log(`[Worker] Job ${String(job.id)} completed successfully`);
});

worker.on("failed", (job, err) => {
  console.error(`[Worker] Job ${String(job?.id)} failed:`, err.message);
});

worker.on("error", (err) => {
  console.error("[Worker] Worker error:", err);
});

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  console.log(`\n${signal} received. Shutting down worker gracefully...`);
  try {
    await worker.close();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    await connection.quit();
    s3Client.destroy();
    console.log("Worker shutdown complete");
  } catch (error: unknown) {
    console.error("Error during shutdown:", error);
    throw error;
  }
};

process.on("SIGTERM", () => {
  gracefulShutdown("SIGTERM").catch((error: unknown) => {
    console.error("Fatal error during SIGTERM shutdown:", error);
    process.exitCode = 1;
  });
});
process.on("SIGINT", () => {
  gracefulShutdown("SIGINT").catch((error: unknown) => {
    console.error("Fatal error during SIGINT shutdown:", error);
    process.exitCode = 1;
  });
});

console.log(`[Worker] Started in ${env.NODE_ENV} mode`);
console.log(`[Worker] Connected to Redis: ${env.REDIS_URL}`);
console.log(`[Worker] S3 Bucket: ${env.S3_BUCKET_NAME}`);
