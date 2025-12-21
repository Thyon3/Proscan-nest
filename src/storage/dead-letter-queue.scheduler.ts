import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DeadLetterQueueService } from './dead-letter-queue.service';

/**
 * Scheduler for processing failed jobs into dead letter queue
 * Runs every hour to move permanently failed jobs
 */
@Injectable()
export class DeadLetterQueueScheduler {
  private readonly logger = new Logger(DeadLetterQueueScheduler.name);

  constructor(private readonly dlqService: DeadLetterQueueService) {}

  /**
   * Processes failed jobs hourly
   */
  @Cron(CronExpression.EVERY_HOUR)
  async processFailedJobs() {
    this.logger.log('Running dead letter queue cleanup');
    
    try {
      await this.dlqService.processFailedJobs();
      
      const stats = await this.dlqService.getStatistics();
      this.logger.log(
        `Dead letter queue stats: ${stats.total} total jobs`,
        stats,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process dead letter queue: ${error.message}`,
        error.stack,
      );
    }
  }
}
