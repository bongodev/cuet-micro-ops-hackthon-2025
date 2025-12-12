/**
 * Queue Management for Long-Running Downloads (Challenge 2)
 *
 * This module implements the polling pattern using BullMQ and Redis.
 * It provides job queue functionality for asynchronous download processing.
 */

import type { Worker, Job } from "bullmq";
import { Queue } from "bullmq";
import { default as Redis } from "ioredis";

// Job data interface
export interface DownloadJobData {
  jobId: string;
  fileId: number;
  timestamp: number;
}

// Job result interface
export interface DownloadJobResult {
  jobId: string;
  fileId: number;
  status: "completed" | "failed";
  s3Key?: string;
  size?: number;
  downloadUrl?: string;
  error?: string;
  processingTimeMs: number;
}

// Job progress interface
export interface DownloadJobProgress {
  percent: number;
  stage: string;
}

// Redis connection factory
export const createRedisConnection = (url: string): Redis => {
  return new Redis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
};

// Create download queue
export const createDownloadQueue = (
  redisUrl: string,
): Queue<DownloadJobData> => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const connection = createRedisConnection(redisUrl);

  return new Queue<DownloadJobData>("downloads", {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    connection,
    defaultJobOptions: {
      attempts: 3, // Retry up to 3 times
      backoff: {
        type: "exponential" as const,
        delay: 2000, // Start with 2 second delay
      },
      removeOnComplete: {
        age: 3600, // Keep completed jobs for 1 hour
        count: 1000, // Keep max 1000 completed jobs
      },
      removeOnFail: {
        age: 86400, // Keep failed jobs for 24 hours
      },
    },
  });
};

// Get job status with details
export const getJobStatus = async (
  queue: Queue<DownloadJobData>,
  jobId: string,
): Promise<{
  jobId: string;
  state: "pending" | "processing" | "completed" | "failed" | "unknown";
  progress?: number;
  error?: string;
  result?: DownloadJobResult;
}> => {
  try {
    const job = await queue.getJob(jobId);

    if (!job) {
      return {
        jobId,
        state: "unknown",
      };
    }

    const state = await job.getState();
    const progress = job.progress as DownloadJobProgress | undefined;

    let mappedState:
      | "pending"
      | "processing"
      | "completed"
      | "failed"
      | "unknown";

    switch (state) {
      case "waiting":
      case "delayed":
        mappedState = "pending";
        break;
      case "active":
        mappedState = "processing";
        break;
      case "completed":
        mappedState = "completed";
        break;
      case "failed":
        mappedState = "failed";
        break;
      default:
        mappedState = "unknown";
    }

    return {
      jobId,
      state: mappedState,
      progress: progress?.percent,
      error: job.failedReason,
      result: job.returnvalue as DownloadJobResult | undefined,
    };
  } catch (error) {
    console.error("Error getting job status:", error);
    return {
      jobId,
      state: "unknown",
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};

// Export types
export type { Queue, Worker, Job };
