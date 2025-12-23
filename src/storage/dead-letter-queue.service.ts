import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import type { Queue, Job } from 'bull';

/**
 * Dead Letter Queue Service
 * Play Store Requirement: Handle permanently failed jobs for manual intervention
 *
 * Monitors failed jobs and moves them to a dead letter queue after max retries
 */
@Injectable()
export class DeadLetterQueueService {
  private readonly logger = new Logger(DeadLetterQueueService.name);

  constructor(
    @InjectQueue('storage-cleanup') private readonly cleanupQueue: Queue,
    @InjectQueue('dead-letter-queue') private readonly dlq: Queue,
  ) {}

  /**
   * Monitors cleanup queue for permanently failed jobs
   * Called periodically by scheduler
   */
  async processFailedJobs(): Promise<void> {
    try {
      const failedJobs = await this.cleanupQueue.getFailed(0, 100);

      this.logger.log(
        `Found ${failedJobs.length} failed jobs in cleanup queue`,
      );

      for (const job of failedJobs) {
        // Check if job has exceeded max attempts
        if (job.attemptsMade >= (job.opts.attempts || 3)) {
          this.logger.warn(
            `Moving job ${job.id} to dead letter queue after ${job.attemptsMade} attempts`,
            { jobId: job.id, data: job.data },
          );

          // Add to dead letter queue
          await this.dlq.add(
            'failed-cleanup',
            {
              originalJobId: job.id,
              originalData: job.data,
              failedAt: new Date().toISOString(),
              attempts: job.attemptsMade,
              error: job.failedReason,
            },
            {
              removeOnComplete: false, // Keep in DLQ for manual review
              removeOnFail: false,
            },
          );

          // Remove from original queue
          await job.remove();

          this.logger.log(`Job ${job.id} moved to dead letter queue`);
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to process failed jobs: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Gets all jobs in dead letter queue
   */
  async getDeadLetterJobs(limit = 50): Promise<Job[]> {
    try {
      const jobs = await this.dlq.getJobs(
        ['waiting', 'active', 'completed', 'failed'],
        0,
        limit - 1,
      );
      return jobs;
    } catch (error) {
      this.logger.error(
        `Failed to get dead letter jobs: ${error.message}`,
        error.stack,
      );
      return [];
    }
  }

  /**
   * Retries a job from dead letter queue
   */
  async retryDeadLetterJob(jobId: string): Promise<void> {
    try {
      const job = await this.dlq.getJob(jobId);
      if (!job) {
        throw new Error(`Job ${jobId} not found in dead letter queue`);
      }

      const originalData = job.data.originalData;

      // Re-add to original queue with fresh attempts
      await this.cleanupQueue.add(originalData, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      });

      // Remove from DLQ
      await job.remove();

      this.logger.log(`Job ${jobId} moved back to cleanup queue for retry`);
    } catch (error) {
      this.logger.error(
        `Failed to retry dead letter job ${jobId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Clears all jobs from dead letter queue (use with caution)
   */
  async clearDeadLetterQueue(): Promise<void> {
    try {
      await this.dlq.clean(0, 'completed');
      await this.dlq.clean(0, 'failed');
      await this.dlq.clean(0, 'active');
      await this.dlq.clean(0, 'wait'); // 'wait' is the correct Bull status, not 'waiting'

      this.logger.log('Dead letter queue cleared');
    } catch (error) {
      this.logger.error(
        `Failed to clear dead letter queue: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Gets statistics about dead letter queue
   */
  async getStatistics(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    total: number;
  }> {
    try {
      const [waiting, active, completed, failed] = await Promise.all([
        this.dlq.getWaitingCount(),
        this.dlq.getActiveCount(),
        this.dlq.getCompletedCount(),
        this.dlq.getFailedCount(),
      ]);

      return {
        waiting,
        active,
        completed,
        failed,
        total: waiting + active + completed + failed,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get DLQ statistics: ${error.message}`,
        error.stack,
      );
      return {
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
        total: 0,
      };
    }
  }
}
