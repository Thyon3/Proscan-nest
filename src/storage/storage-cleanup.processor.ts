import { Processor, Process } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { StorageCleanupJob } from './storage-cleanup.service';

/**
 * Bull processor for handling storage cleanup jobs
 * Retries failed storage deletions with exponential backoff
 */
@Processor('storage-cleanup')
export class StorageCleanupProcessor {
  private readonly logger = new Logger(StorageCleanupProcessor.name);
  private readonly supabase: SupabaseClient;
  private readonly storageBucket = 'documents';

  constructor(private readonly configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !supabaseAnonKey) {
      this.logger.warn(
        'SUPABASE_URL or SUPABASE_ANON_KEY not configured - Storage cleanup will fail',
      );
    } else {
      this.supabase = createClient(supabaseUrl, supabaseAnonKey);
    }
  }

  @Process()
  async handleStorageCleanup(job: Job<StorageCleanupJob>) {
    const { documentId, userId, fileUrl, thumbnailUrl } = job.data;

    this.logger.log(
      `Processing storage cleanup job for document ${documentId} (attempt ${job.attemptsMade + 1}/${job.opts.attempts})`,
      { documentId, userId, attempt: job.attemptsMade + 1 },
    );

    try {
      if (!this.supabase) {
        throw new Error('Supabase client not initialized');
      }

      const filesToDelete: string[] = [];

      // Extract file path from fileUrl
      if (fileUrl) {
        const filePath = this.extractStoragePath(fileUrl);
        if (filePath) {
          filesToDelete.push(filePath);
        } else {
          // Fallback: construct path from userId and documentId
          filesToDelete.push(`${userId}/${documentId}.pdf`);
          filesToDelete.push(`${userId}/${documentId}.docx`);
        }
      }

      // Extract thumbnail path from thumbnailUrl
      if (thumbnailUrl) {
        const thumbPath = this.extractStoragePath(thumbnailUrl);
        if (thumbPath) {
          filesToDelete.push(thumbPath);
        } else {
          // Fallback: construct thumbnail path
          filesToDelete.push(`${userId}/${documentId}_thumb.jpg`);
        }
      }

      if (filesToDelete.length === 0) {
        this.logger.warn(
          `No files to delete for document ${documentId}`,
          { documentId },
        );
        return;
      }

      // Delete files from Supabase Storage
      const { data, error } = await this.supabase.storage
        .from(this.storageBucket)
        .remove(filesToDelete);

      if (error) {
        // If files don't exist, that's okay - they're already deleted
        if (error.message.includes('not found') || error.message.includes('does not exist')) {
          this.logger.log(
            `Files already deleted or not found for document ${documentId}`,
            { documentId, files: filesToDelete },
          );
          return;
        }

        // Other errors should be retried
        throw new Error(
          `Failed to delete files from storage: ${error.message}`,
        );
      }

      this.logger.log(
        `✅ Successfully deleted ${data?.length || 0} file(s) from storage for document ${documentId}`,
        { documentId, deletedFiles: data },
      );
    } catch (error) {
      this.logger.error(
        `Failed to cleanup storage for document ${documentId}: ${error.message}`,
        error.stack,
        {
          documentId,
          userId,
          attempt: job.attemptsMade + 1,
          maxAttempts: job.opts.attempts,
        },
      );

      // Re-throw to trigger retry mechanism
      throw error;
    }
  }

  /**
   * Extracts storage path from Supabase Storage URL
   */
  private extractStoragePath(url: string): string | null {
    try {
      const urlObj = new URL(url);
      const pathSegments = urlObj.pathname.split('/');

      const bucketIndex = pathSegments.indexOf(this.storageBucket);
      if (bucketIndex >= 0 && bucketIndex < pathSegments.length - 1) {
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

