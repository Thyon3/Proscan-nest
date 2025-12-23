import { Processor, InjectQueue } from '@nestjs/bull';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bull';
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
 *
 * Uses manual registration instead of decorator-based to prevent duplicate handler registration errors
 */
@Processor('documents-cleanup')
export class DocumentsCleanupProcessor implements OnModuleInit {
  private readonly logger = new Logger(DocumentsCleanupProcessor.name);
  private readonly retentionDays: number;
  private readonly supabase: SupabaseClient;
  private readonly storageBucket = 'documents';
  private isHandlerRegistered = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storageCleanupService: StorageCleanupService,
    @InjectQueue('documents-cleanup') private readonly queue: Queue,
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

  /**
   * Manually register the processor handler to prevent duplicate registration errors
   * This is called once when the module initializes
   */
  async onModuleInit() {
    if (this.isHandlerRegistered) {
      this.logger.warn(
        'Handler already registered, skipping duplicate registration',
      );
      return;
    }

    try {
      // Manually register the processor handler
      this.queue.process(
        'cleanup-retention',
        (job: Job<DocumentsCleanupJob>) => {
          return this.handleRetentionCleanup(job);
        },
      );

      this.isHandlerRegistered = true;
      this.logger.log(
        'Successfully registered cleanup-retention processor handler',
      );
    } catch (error) {
      // If handler already exists, log warning but don't fail
      if (
        error.message &&
        error.message.includes('Cannot define the same handler twice')
      ) {
        this.logger.warn(
          'Handler already registered (likely from hot-reload), continuing...',
        );
        this.isHandlerRegistered = true;
      } else {
        this.logger.error(
          `Failed to register cleanup-retention processor: ${error.message}`,
          error.stack,
        );
        throw error;
      }
    }
  }

  /**
   * Handles the retention cleanup job
   * This method is called by the manually registered queue processor
   */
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

  /**
   * Deletes files from Supabase Storage for a document
   *
   * @param document - Document record with fileUrl and thumbnailUrl
   * @throws Error if deletion fails
   */
  private async deleteFromStorage(document: any): Promise<void> {
    if (!this.supabase) {
      this.logger.warn(
        'Supabase client not initialized, skipping storage deletion',
      );
      return;
    }

    const filesToDelete: string[] = [];

    // Extract file path from fileUrl
    if (document.fileUrl) {
      const filePath = this.extractStoragePath(document.fileUrl);
      if (filePath) {
        filesToDelete.push(filePath);
      }
    }

    // Extract thumbnail path from thumbnailUrl
    if (document.thumbnailUrl) {
      const thumbPath = this.extractStoragePath(document.thumbnailUrl);
      if (thumbPath) {
        filesToDelete.push(thumbPath);
      }
    }

    if (filesToDelete.length === 0) {
      this.logger.warn(
        `No valid storage paths found for document ${document.id}`,
        { fileUrl: document.fileUrl, thumbnailUrl: document.thumbnailUrl },
      );
      return;
    }

    try {
      const { data, error } = await this.supabase.storage
        .from(this.storageBucket)
        .remove(filesToDelete);

      if (error) {
        throw new Error(`Supabase storage deletion error: ${error.message}`);
      }

      this.logger.log(
        `✅ Successfully deleted ${data?.length || 0} file(s) from Supabase Storage for document ${document.id}`,
        { deletedFiles: data, documentId: document.id },
      );
    } catch (error) {
      this.logger.error(
        `Failed to delete files from Supabase Storage for document ${document.id}: ${error.message}`,
        error.stack,
        { documentId: document.id, filesToDelete },
      );
      throw error;
    }
  }

  /**
   * Extracts storage path from Supabase Storage URL
   *
   * @param url - Supabase Storage public URL
   * @returns Storage path or null if extraction fails
   */
  private extractStoragePath(url: string): string | null {
    try {
      // Supabase Storage URL format:
      // https://{project}.supabase.co/storage/v1/object/public/{bucket}/{path}
      const urlObj = new URL(url);
      const pathSegments = urlObj.pathname.split('/');

      // Find the bucket index
      const bucketIndex = pathSegments.indexOf(this.storageBucket);
      if (bucketIndex >= 0 && bucketIndex < pathSegments.length - 1) {
        // Extract path after bucket name
        const path = pathSegments.slice(bucketIndex + 1).join('/');
        return path;
      }

      return null;
    } catch (error) {
      this.logger.warn(`Failed to extract storage path from URL: ${url}`, {
        error: error.message,
      });
      return null;
    }
  }
}
