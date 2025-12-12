import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';

export interface StorageCleanupJob {
  documentId: string;
  userId: string;
  fileUrl: string;
  thumbnailUrl: string | null;
  attempts?: number;
}

/**
 * Service for queuing storage cleanup jobs
 * Handles failed storage deletions by queuing them for background retry
 */
@Injectable()
export class StorageCleanupService {
  private readonly logger = new Logger(StorageCleanupService.name);
  private readonly queueName = 'storage-cleanup';

  constructor(
    @InjectQueue('storage-cleanup') private readonly cleanupQueue: Queue,
  ) {}

  /**
   * Queues a storage cleanup job for background processing
   *
   * @param documentId - Document UUID
   * @param document - Document data with file URLs
   * @param userId - User UUID
   */
  async queueCleanup(
    documentId: string,
    document: {
      fileUrl: string;
      thumbnailUrl: string | null;
    },
    userId: string,
  ): Promise<void> {
    try {
      const jobData: StorageCleanupJob = {
        documentId,
        userId,
        fileUrl: document.fileUrl,
        thumbnailUrl: document.thumbnailUrl,
      };

      await this.cleanupQueue.add(jobData, {
        attempts: 3, // Max 3 retry attempts
        backoff: {
          type: 'exponential',
          delay: 5000, // Start with 5 seconds, then 10s, 20s
        },
        removeOnComplete: true, // Remove completed jobs
        removeOnFail: false, // Keep failed jobs for manual inspection
      });

      this.logger.log(
        `Queued storage cleanup job for document ${documentId}`,
        { documentId, userId },
      );
    } catch (error) {
      this.logger.error(
        `Failed to queue storage cleanup job: ${error.message}`,
        error.stack,
        { documentId, userId },
      );
      // Don't throw - this is a best-effort operation
    }
  }

  /**
   * Gets the number of pending cleanup jobs
   */
  async getPendingJobCount(): Promise<number> {
    try {
      const [waiting, active, delayed, failed] = await Promise.all([
        this.cleanupQueue.getWaitingCount(),
        this.cleanupQueue.getActiveCount(),
        this.cleanupQueue.getDelayedCount(),
        this.cleanupQueue.getFailedCount(),
      ]);

      return waiting + active + delayed;
    } catch (error) {
      this.logger.error(
        `Failed to get pending job count: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Gets failed jobs for manual inspection/retry
   */
  async getFailedJobs(limit = 10) {
    try {
      const failed = await this.cleanupQueue.getFailed(0, limit - 1);
      return failed;
    } catch (error) {
      this.logger.error(
        `Failed to get failed jobs: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Retries a failed job by ID
   */
  async retryFailedJob(jobId: string): Promise<void> {
    try {
      const job = await this.cleanupQueue.getJob(jobId);
      if (!job) {
        throw new Error(`Job ${jobId} not found`);
      }

      await job.retry();
      this.logger.log(`Retried failed job ${jobId}`);
    } catch (error) {
      this.logger.error(
        `Failed to retry job ${jobId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}

