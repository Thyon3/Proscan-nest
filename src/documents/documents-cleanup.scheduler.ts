import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bull';
import type { Queue } from 'bull';

/**
 * Scheduler for document cleanup jobs
 * Runs daily to clean up soft-deleted documents past retention period
 */
@Injectable()
export class DocumentsCleanupScheduler {
  private readonly logger = new Logger(DocumentsCleanupScheduler.name);

  constructor(
    @InjectQueue('documents-cleanup')
    private readonly cleanupQueue: Queue,
  ) { }

  /**
   * Runs daily at 2 AM to clean up soft-deleted documents
   * Cron: 0 2 * * * (every day at 2:00 AM)
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async handleRetentionCleanup() {
    this.logger.log('Scheduled retention cleanup job triggered');

    try {
      await this.cleanupQueue.add(
        'cleanup-retention',
        { type: 'cleanup_retention' },
        {
          removeOnComplete: true,
          removeOnFail: false,
        },
      );

      this.logger.log('Retention cleanup job queued successfully');
    } catch (error) {
      this.logger.error(
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        `Failed to queue retention cleanup job: ${error.message}`,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        error.stack,
      );
    }
  }
}
