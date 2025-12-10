import { Processor, Process } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PrismaService } from '../prisma/prisma.service';
import { StorageCleanupService } from '../storage/storage-cleanup.service';

interface DocumentsCleanupJob {
  type: 'cleanup_retention';
}

/**
 * Bull processor for cleaning up soft-deleted documents after retention period
 * Runs daily to permanently delete documents that have been soft-deleted for more than retention days
 */
@Processor('documents-cleanup')
export class DocumentsCleanupProcessor {
  private readonly logger = new Logger(DocumentsCleanupProcessor.name);
  private readonly retentionDays: number;
  private readonly supabase: SupabaseClient;
  private readonly storageBucket = 'documents';

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storageCleanupService: StorageCleanupService,
  ) {
    this.retentionDays = this.configService.get<number>(
      'SOFT_DELETE_RETENTION_DAYS',
      7,
    );

    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');

    if (supabaseUrl && supabaseAnonKey) {
      this.supabase = createClient(supabaseUrl, supabaseAnonKey);
    }
  }

  @Process('cleanup-retention')
  async handleRetentionCleanup(job: Job<DocumentsCleanupJob>) {
    this.logger.log(
      `Starting retention cleanup job (retention period: ${this.retentionDays} days)`,
    );

    try {
      // Calculate cutoff date (documents deleted before this date should be permanently deleted)
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - this.retentionDays);

      // Find all soft-deleted documents past retention period
      const documentsToDelete = await this.prisma.document.findMany({
        where: {
          isDeleted: true,
          deletedAt: {
            lte: cutoffDate,
          },
        },
        take: 100, // Process in batches to avoid memory issues
      });

      if (documentsToDelete.length === 0) {
        this.logger.log('No documents found for retention cleanup');
        return { processed: 0 };
      }

      this.logger.log(
        `Found ${documentsToDelete.length} document(s) to permanently delete`,
      );

      let processed = 0;
      let failed = 0;

      // Process each document
      for (const document of documentsToDelete) {
        try {
          // 1. Attempt to delete from storage
          try {
            // Use the storage cleanup service to queue deletion if needed
            // For now, we'll try direct deletion first
            // If it fails, it will be queued by the storage cleanup service
            await this.deleteFromStorage(document);
          } catch (error) {
            this.logger.warn(
              `Failed to delete storage for document ${document.id}, queuing for retry: ${error.message}`,
            );
            await this.storageCleanupService.queueCleanup(
              document.id,
              document,
              document.userId,
            );
          }

          // 2. Permanently delete from database
          await this.prisma.document.delete({
            where: { id: document.id },
          });

          processed++;
          this.logger.log(
            `✅ Permanently deleted document ${document.id} (was soft-deleted on ${document.deletedAt})`,
          );
        } catch (error) {
          failed++;
          this.logger.error(
            `Failed to permanently delete document ${document.id}: ${error.message}`,
            error.stack,
            { documentId: document.id },
          );
        }
      }

      this.logger.log(
        `Retention cleanup completed: ${processed} deleted, ${failed} failed`,
      );

      return { processed, failed, total: documentsToDelete.length };
    } catch (error) {
      this.logger.error(
        `Retention cleanup job failed: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

}

