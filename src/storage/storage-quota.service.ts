import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

/**
 * Storage Quota Service
 * Play Store Requirement: Manage per-user storage quotas to prevent abuse
 */
@Injectable()
export class StorageQuotaService {
  private readonly logger = new Logger(StorageQuotaService.name);

  // Storage quota limits (in bytes)
  private readonly FREE_TIER_QUOTA = 1 * 1024 * 1024 * 1024; // 1 GB
  private readonly PRO_TIER_QUOTA = 50 * 1024 * 1024 * 1024; // 50 GB
  private readonly GRACE_PERCENTAGE = 10; // 10% grace over limit

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Gets user's storage quota limit based on subscription tier
   */
  async getUserQuotaLimit(userId: string): Promise<number> {
    try {
      const profile = await this.prisma.profile.findUnique({
        where: { id: userId },
        select: { isPro: true },
      });

      if (!profile) {
        return this.FREE_TIER_QUOTA;
      }

      return profile.isPro ? this.PRO_TIER_QUOTA : this.FREE_TIER_QUOTA;
    } catch (error) {
      this.logger.error(
        `Failed to get quota limit for user ${userId}: ${error.message}`,
        error.stack,
      );
      return this.FREE_TIER_QUOTA; // Default to free tier on error
    }
  }

  /**
   * Calculates user's current storage usage
   * Sums up all document file sizes
   */
  async getUserStorageUsage(userId: string): Promise<number> {
    try {
      // This is a placeholder - in production, you'd track actual file sizes
      // For now, we'll estimate based on document count and average size
      const documentCount = await this.prisma.document.count({
        where: { userId, isDeleted: false },
      });

      // Estimate: Average document is 2MB (PDF) + 100KB (thumbnail)
      const estimatedSize = documentCount * (2.1 * 1024 * 1024);

      this.logger.debug(
        `Storage usage for user ${userId}: ${estimatedSize} bytes (${documentCount} documents)`,
      );

      return estimatedSize;
    } catch (error) {
      this.logger.error(
        `Failed to calculate storage usage for user ${userId}: ${error.message}`,
        error.stack,
      );
      return 0;
    }
  }

  /**
   * Checks if user has enough quota for new file
   */
  async hasQuotaForFile(
    userId: string,
    fileSize: number,
  ): Promise<{
    hasQuota: boolean;
    usage: number;
    limit: number;
    message?: string;
  }> {
    try {
      const [usage, limit] = await Promise.all([
        this.getUserStorageUsage(userId),
        this.getUserQuotaLimit(userId),
      ]);

      const graceLimit = limit + (limit * this.GRACE_PERCENTAGE) / 100;
      const hasQuota = usage + fileSize <= graceLimit;

      if (!hasQuota) {
        const usageMB = Math.round(usage / (1024 * 1024));
        const limitMB = Math.round(limit / (1024 * 1024));
        const fileSizeMB = Math.round(fileSize / (1024 * 1024));

        return {
          hasQuota: false,
          usage,
          limit,
          message: `Storage quota exceeded. Current usage: ${usageMB}MB, Limit: ${limitMB}MB, Attempted upload: ${fileSizeMB}MB. Please delete some documents or upgrade to Pro.`,
        };
      }

      return { hasQuota: true, usage, limit };
    } catch (error) {
      this.logger.error(
        `Failed to check quota for user ${userId}: ${error.message}`,
        error.stack,
      );
      // On error, allow the upload (fail open for better UX)
      return { hasQuota: true, usage: 0, limit: this.FREE_TIER_QUOTA };
    }
  }

  /**
   * Gets quota status for user (for UI display)
   */
  async getQuotaStatus(userId: string): Promise<{
    usage: number;
    limit: number;
    usagePercentage: number;
    remainingBytes: number;
    tier: 'free' | 'pro';
  }> {
    try {
      const [usage, limit] = await Promise.all([
        this.getUserStorageUsage(userId),
        this.getUserQuotaLimit(userId),
      ]);

      const profile = await this.prisma.profile.findUnique({
        where: { id: userId },
        select: { isPro: true },
      });

      const usagePercentage = Math.round((usage / limit) * 100);
      const remainingBytes = Math.max(0, limit - usage);

      return {
        usage,
        limit,
        usagePercentage,
        remainingBytes,
        tier: profile?.isPro ? 'pro' : 'free',
      };
    } catch (error) {
      this.logger.error(
        `Failed to get quota status for user ${userId}: ${error.message}`,
        error.stack,
      );
      return {
        usage: 0,
        limit: this.FREE_TIER_QUOTA,
        usagePercentage: 0,
        remainingBytes: this.FREE_TIER_QUOTA,
        tier: 'free',
      };
    }
  }

  /**
   * Checks if user is approaching quota limit (>80%)
   */
  async isApproachingLimit(userId: string): Promise<boolean> {
    const status = await this.getQuotaStatus(userId);
    return status.usagePercentage >= 80;
  }

  /**
   * Formats bytes to human-readable format
   */
  static formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }
}
