import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'SOFT_DELETE'
  | 'HARD_DELETE'
  | 'DOWNLOAD'
  | 'UPLOAD'
  | 'SEARCH';

export interface AuditLogData {
  documentId: string;
  userId: string;
  action: AuditAction;
  oldData?: Record<string, any>;
  newData?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Service for logging document operations for compliance and auditing
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Logs a document creation
   */
  async logCreate(data: Omit<AuditLogData, 'action'>): Promise<void> {
    await this.log({
      ...data,
      action: 'CREATE',
    });
  }

  /**
   * Logs a document update
   */
  async logUpdate(
    documentId: string,
    userId: string,
    oldData: Record<string, any>,
    newData: Record<string, any>,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.log({
      documentId,
      userId,
      action: 'UPDATE',
      oldData: this.sanitizeData(oldData),
      newData: this.sanitizeData(newData),
      ipAddress,
      userAgent,
    });
  }

  /**
   * Logs a document deletion (soft or hard)
   */
  async logDelete(
    documentId: string,
    userId: string,
    action: 'SOFT_DELETE' | 'HARD_DELETE',
    oldData: Record<string, any>,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.log({
      documentId,
      userId,
      action,
      oldData: this.sanitizeData(oldData),
      ipAddress,
      userAgent,
    });
  }

  /**
   * Internal method to create audit log entry
   */
  private async log(data: AuditLogData): Promise<void> {
    try {
      await this.prisma.documentAuditLog.create({
        data: {
          documentId: data.documentId,
          userId: data.userId,
          action: data.action,
          oldData: data.oldData as Prisma.InputJsonValue,
          newData: data.newData as Prisma.InputJsonValue,
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        },
      });

      this.logger.debug(
        `Audit log created: ${data.action} for document ${data.documentId}`,
        {
          documentId: data.documentId,
          userId: data.userId,
          action: data.action,
        },
      );
    } catch (error) {
      // Don't throw - audit logging should not break the main operation
      this.logger.error(
        `Failed to create audit log: ${error.message}`,
        error.stack,
        { documentId: data.documentId, action: data.action },
      );
    }
  }

  /**
   * Sanitizes data before storing in audit log
   * Removes sensitive information and limits size
   */
  private sanitizeData(data: Record<string, any>): Record<string, any> {
    const sanitized: Record<string, any> = {};

    // Only include relevant fields (exclude sensitive data)
    const allowedFields = [
      'id',
      'title',
      'format',
      'pageCount',
      'scanMode',
      'colorProfile',
      'fileUrl',
      'thumbnailUrl',
      'isDeleted',
      'deletedAt',
    ];

    for (const key of allowedFields) {
      if (key in data) {
        // Truncate long strings (like URLs) to prevent excessive storage
        const value = data[key];
        if (typeof value === 'string' && value.length > 500) {
          sanitized[key] = value.substring(0, 500) + '...';
        } else {
          sanitized[key] = value;
        }
      }
    }

    return sanitized;
  }

  /**
   * Gets audit logs for a document
   */
  async getDocumentAuditLogs(
    documentId: string,
    limit: number = 50,
  ): Promise<any[]> {
    try {
      return await this.prisma.documentAuditLog.findMany({
        where: { documentId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    } catch (error) {
      this.logger.error(
        `Failed to get audit logs for document ${documentId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Gets audit logs for a user
   */
  async getUserAuditLogs(userId: string, limit: number = 50): Promise<any[]> {
    try {
      return await this.prisma.documentAuditLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
    } catch (error) {
      this.logger.error(
        `Failed to get audit logs for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Logs a document download
   */
  async logDownload(
    documentId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.log({
      documentId,
      userId,
      action: 'DOWNLOAD',
      ipAddress: ipAddress || 'unknown',
      userAgent: userAgent || 'unknown',
    });
  }

  /**
   * Logs a document upload
   */
  async logUpload(
    documentId: string,
    userId: string,
    fileSize?: number,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.log({
      documentId,
      userId,
      action: 'UPLOAD',
      newData: fileSize ? { fileSize } : undefined,
      ipAddress: ipAddress || 'unknown',
      userAgent: userAgent || 'unknown',
    });
  }

  /**
   * Logs a search operation
   */
  async logSearch(
    userId: string,
    query?: string,
    filters?: Record<string, any>,
    resultCount?: number,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    // Use a special documentId for search operations
    await this.log({
      documentId: 'SEARCH_OPERATION',
      userId,
      action: 'SEARCH',
      newData: {
        query: query?.substring(0, 200), // Limit query length
        filters,
        resultCount,
      },
      ipAddress: ipAddress || 'unknown',
      userAgent: userAgent || 'unknown',
    });
  }

  /**
   * Gets all audit logs (admin only)
   */
  async getAllAuditLogs(
    limit: number = 100,
    offset: number = 0,
    action?: AuditAction,
    userId?: string,
  ): Promise<{ logs: any[]; total: number }> {
    try {
      const where: any = {};
      if (action) where.action = action;
      if (userId) where.userId = userId;

      const [logs, total] = await Promise.all([
        this.prisma.documentAuditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: limit,
          skip: offset,
        }),
        this.prisma.documentAuditLog.count({ where }),
      ]);

      return { logs, total };
    } catch (error) {
      this.logger.error(
        `Failed to get audit logs: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
