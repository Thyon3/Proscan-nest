import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { SearchDocumentsDto } from './dto/search-documents.dto';
import { Prisma } from '@prisma/client';
import { StorageCleanupService } from '../storage/storage-cleanup.service';
import { AuditLogService } from '../audit/audit-log.service';
import { PathValidator } from '../common/utils/path-validator.util';

/**
 * Documents Service - Handles document CRUD operations
 * Manages document metadata in PostgreSQL with Supabase Storage URLs
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly supabase: SupabaseClient;
  private readonly storageBucket = 'documents';

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly storageCleanupService: StorageCleanupService,
    private readonly auditLogService: AuditLogService,
  ) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !supabaseAnonKey) {
      this.logger.warn(
        'SUPABASE_URL or SUPABASE_ANON_KEY not configured - Storage deletion will be skipped',
      );
    } else {
      this.supabase = createClient(supabaseUrl, supabaseAnonKey);
    }
  }

  /**
   * Creates a new document for a user
   *
   * @param userId - User UUID
   * @param data - Document data
   * @returns Created document
   */
  async createDocument(userId: string, data: CreateDocumentDto) {
    try {
      this.logger.log(`Creating document ${data.id} for user ${userId}`);

      // Check if document with this ID already exists
      const existing = await this.prisma.document.findUnique({
        where: { id: data.id },
      });

      if (existing) {
        if (existing.userId !== userId) {
          this.logger.warn(
            `Document ${data.id} exists but belongs to different user`,
          );
          throw new ConflictException('Document ID already exists');
        }
        // If same user, update instead
        this.logger.log(`Document ${data.id} exists for user, updating instead`);
        return this.updateDocument(userId, data.id, {
          title: data.title,
          fileUrl: data.fileUrl,
          thumbnailUrl: data.thumbnailUrl,
          format: data.format,
          pageCount: data.pageCount,
          scanMode: data.scanMode,
          colorProfile: data.colorProfile,
          textContent: data.textContent,
          tags: data.tags,
          metadata: data.metadata,
        });
      }

      // Verify user exists
      const user = await this.prisma.profile.findUnique({
        where: { id: userId },
      });

      if (!user) {
        this.logger.warn(`User ${userId} not found`);
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Create document with all metadata fields
      const document = await this.prisma.document.create({
        data: {
          id: data.id,
          userId,
          title: data.title,
          fileUrl: data.fileUrl,
          thumbnailUrl: data.thumbnailUrl || null,
          format: data.format,
          pageCount: data.pageCount,
          scanMode: data.scanMode,
          colorProfile: data.colorProfile || 'color',
          textContent: data.textContent || null,
          tags: (data.tags || []) as Prisma.InputJsonValue,
          metadata: (data.metadata || {}) as Prisma.InputJsonValue,
        },
      });

      this.logger.log(
        `✅ Document ${document.id} created successfully in PostgreSQL`,
      );
      this.logger.debug('Document details', {
        id: document.id,
        title: document.title,
        format: document.format,
        pageCount: document.pageCount,
        scanMode: document.scanMode,
        colorProfile: document.colorProfile,
        hasTextContent: !!document.textContent,
        tagsCount: Array.isArray(document.tags) ? document.tags.length : 0,
        metadataCount: typeof document.metadata === 'object' && document.metadata !== null
          ? Object.keys(document.metadata).length
          : 0,
        fileUrl: document.fileUrl,
        thumbnailUrl: document.thumbnailUrl,
      });

      // Log audit event
      await this.auditLogService.logCreate({
        documentId: document.id,
        userId,
        newData: document as any,
        ipAddress,
        userAgent,
      });

      return document;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      this.logger.error(
        `Failed to create document ${data.id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Updates an existing document
   *
   * @param userId - User UUID
   * @param documentId - Document UUID
   * @param data - Update data
   * @param ipAddress - Optional IP address for audit logging
   * @param userAgent - Optional user agent for audit logging
   * @returns Updated document
   */
  async updateDocument(
    userId: string,
    documentId: string,
    data: UpdateDocumentDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    try {
      this.logger.log(`Updating document ${documentId} for user ${userId}`);

      // Verify document exists and belongs to user
      const existing = await this.prisma.document.findUnique({
        where: { id: documentId },
      });

      if (!existing) {
        this.logger.warn(`Document ${documentId} not found`);
        throw new NotFoundException(`Document with ID ${documentId} not found`);
      }

      if (existing.userId !== userId) {
        this.logger.warn(
          `Document ${documentId} does not belong to user ${userId}`,
        );
        throw new NotFoundException('Document not found');
      }

      // If fileUrl is being updated, delete old file from storage
      if (data.fileUrl && existing.fileUrl !== data.fileUrl) {
        this.logger.log(
          `File URL changed for document ${documentId}, deleting old file from storage: ${existing.fileUrl}`,
        );
        try {
          await this.deleteFromSupabaseStorage(existing, userId);
          this.logger.log(
            `Successfully deleted old file from storage for document ${documentId}`,
          );
        } catch (error) {
          this.logger.warn(
            `Failed to delete old file from storage (continuing with update): ${error.message}`,
            { error: error.message, documentId, oldFileUrl: existing.fileUrl },
          );
          // Continue with update - old file will be orphaned but update succeeds
          // This will be cleaned up by the background cleanup job
        }
      }

      // If thumbnailUrl is being updated, delete old thumbnail from storage
      if (
        data.thumbnailUrl !== undefined &&
        existing.thumbnailUrl &&
        existing.thumbnailUrl !== data.thumbnailUrl
      ) {
        this.logger.log(
          `Thumbnail URL changed for document ${documentId}, deleting old thumbnail from storage`,
        );
        try {
          // Delete only the thumbnail (not the main file)
          const thumbPath = this.extractStoragePath(existing.thumbnailUrl);
          if (thumbPath && this.supabase) {
            await this.supabase.storage
              .from(this.storageBucket)
              .remove([thumbPath]);
            this.logger.log(
              `Successfully deleted old thumbnail from storage for document ${documentId}`,
            );
          }
        } catch (error) {
          this.logger.warn(
            `Failed to delete old thumbnail from storage (continuing with update): ${error.message}`,
            { error: error.message, documentId },
          );
          // Continue with update
        }
      }

      // Build update data (only include provided fields)
      const updateData: Prisma.DocumentUpdateInput = {
        updatedAt: new Date(),
      };

      if (data.title !== undefined) updateData.title = data.title;
      if (data.fileUrl !== undefined) updateData.fileUrl = data.fileUrl;
      if (data.thumbnailUrl !== undefined)
        updateData.thumbnailUrl = data.thumbnailUrl || null;
      if (data.format !== undefined) updateData.format = data.format;
      if (data.pageCount !== undefined) updateData.pageCount = data.pageCount;
      if (data.scanMode !== undefined) updateData.scanMode = data.scanMode;
      if (data.colorProfile !== undefined)
        updateData.colorProfile = data.colorProfile;
      if (data.textContent !== undefined)
        updateData.textContent = data.textContent || null;
      if (data.tags !== undefined)
        updateData.tags = data.tags as Prisma.InputJsonValue;
      if (data.metadata !== undefined)
        updateData.metadata = data.metadata as Prisma.InputJsonValue;

      const document = await this.prisma.document.update({
        where: { id: documentId },
        data: updateData,
      });

      this.logger.log(`Document ${document.id} updated successfully`);
      return document;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to update document ${documentId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Retrieves all documents for a user
   *
   * @param userId - User UUID
   * @param page - Page number (0-indexed)
   * @param pageSize - Number of items per page
   * @returns Paginated documents
   */
  async getUserDocuments(
    userId: string,
    page: number = 0,
    pageSize: number = 20,
  ) {
    try {
      const skip = page * pageSize;
      const take = pageSize;

      // Filter out soft-deleted documents
      const where = {
        userId,
        isDeleted: false,
      };

      const [documents, total] = await Promise.all([
        this.prisma.document.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        this.prisma.document.count({
          where,
        }),
      ]);

      return {
        documents,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
          hasMore: skip + take < total,
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to get documents for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Searches documents with query, filtering, sorting, and pagination
   *
   * @param userId - User UUID
   * @param searchDto - Search parameters
   * @returns Paginated search results
   */
  async searchDocuments(
    userId: string,
    searchDto: SearchDocumentsDto,
  ) {
    try {
      const page = searchDto.page ?? 0;
      const pageSize = searchDto.pageSize ?? 20;
      const skip = page * pageSize;
      const take = pageSize;

      // Build where clause
      const where: Prisma.DocumentWhereInput = {
        userId,
        isDeleted: false, // Always exclude soft-deleted documents
      };

      // Add search query filter (searches title, textContent, and tags)
      if (searchDto.q && searchDto.q.trim().length > 0) {
        const query = searchDto.q.trim();
        where.OR = [
          { title: { contains: query, mode: 'insensitive' } },
          { textContent: { contains: query, mode: 'insensitive' } },
          { tags: { path: '$[*]', string_contains: query } },
        ];
      }

      // Add scanMode filter
      if (searchDto.scanMode) {
        where.scanMode = searchDto.scanMode;
      }

      // Add date range filters
      if (searchDto.dateFrom || searchDto.dateTo) {
        where.createdAt = {};
        if (searchDto.dateFrom) {
          const dateFrom = new Date(searchDto.dateFrom);
          if (!isNaN(dateFrom.getTime())) {
            where.createdAt.gte = dateFrom;
          }
        }
        if (searchDto.dateTo) {
          const dateTo = new Date(searchDto.dateTo);
          if (!isNaN(dateTo.getTime())) {
            where.createdAt.lte = dateTo;
          }
        }
      }

      // Add page count range filters
      if (searchDto.minPages !== undefined || searchDto.maxPages !== undefined) {
        where.pageCount = {};
        if (searchDto.minPages !== undefined) {
          where.pageCount.gte = searchDto.minPages;
        }
        if (searchDto.maxPages !== undefined) {
          where.pageCount.lte = searchDto.maxPages;
        }
      }

      // Build orderBy clause
      let orderBy: Prisma.DocumentOrderByWithRelationInput;
      const order = searchDto.order ?? 'desc';
      const sortBy = searchDto.sortBy ?? 'date';

      switch (sortBy) {
        case 'title':
          orderBy = { title: order };
          break;
        case 'size':
        case 'pages':
          orderBy = { pageCount: order };
          break;
        case 'date':
        default:
          orderBy = { createdAt: order };
          break;
      }

      // Execute query with pagination
      const [documents, total] = await Promise.all([
        this.prisma.document.findMany({
          where,
          orderBy,
          skip,
          take,
        }),
        this.prisma.document.count({
          where,
        }),
      ]);

      this.logger.debug('Search documents query', {
        userId,
        query: searchDto.q,
        scanMode: searchDto.scanMode,
        sortBy,
        order,
        page,
        pageSize,
        total,
        resultsCount: documents.length,
      });

      return {
        documents,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
          hasMore: skip + take < total,
        },
      };
    } catch (error) {
      this.logger.error(
        `Failed to search documents for user ${userId}: ${error.message}`,
        error.stack,
        { searchDto },
      );
      throw error;
    }
  }

  /**
   * Retrieves documents updated since a timestamp (for sync)
   *
   * @param userId - User UUID
   * @param since - ISO 8601 timestamp
   * @returns Documents updated since timestamp
   */
  async getDocumentsSince(userId: string, since?: string) {
    try {
      const where: Prisma.DocumentWhereInput = {
        userId,
        isDeleted: false, // Exclude soft-deleted documents
      };

      if (since) {
        const sinceDate = new Date(since);
        if (isNaN(sinceDate.getTime())) {
          throw new BadRequestException('Invalid timestamp format');
        }
        where.updatedAt = {
          gt: sinceDate,
        };
      }

      const documents = await this.prisma.document.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
      });

      return documents;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      this.logger.error(
        `Failed to sync documents for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Retrieves a single document by ID
   *
   * @param userId - User UUID
   * @param documentId - Document UUID
   * @returns Document
   */
  async getDocumentById(userId: string, documentId: string) {
    try {
      const document = await this.prisma.document.findFirst({
        where: {
          id: documentId,
          userId,
          isDeleted: false, // Exclude soft-deleted documents
        },
      });

      if (!document) {
        this.logger.warn(
          `Document ${documentId} not found for user ${userId}`,
        );
        throw new NotFoundException('Document not found');
      }

      return document;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to get document ${documentId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Deletes a document from both Supabase Storage and PostgreSQL
   * Uses transaction to ensure data consistency
   * Supports soft delete (default) and hard delete
   *
   * @param userId - User UUID
   * @param documentId - Document UUID
   * @param hardDelete - If true, permanently deletes. If false (default), soft deletes.
   * @param ipAddress - Optional IP address for audit logging
   * @param userAgent - Optional user agent for audit logging
   */
  async deleteDocument(
    userId: string,
    documentId: string,
    hardDelete: boolean = false,
    ipAddress?: string,
    userAgent?: string,
  ) {
    try {
      this.logger.log(`Deleting document ${documentId} for user ${userId}`);

      if (hardDelete) {
        // Hard delete: permanently remove from storage and database
        return this.hardDeleteDocument(userId, documentId, ipAddress, userAgent);
      } else {
        // Soft delete: mark as deleted, schedule background cleanup after retention period
        return this.softDeleteDocument(userId, documentId, ipAddress, userAgent);
      }
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to delete document ${documentId}: ${error.message}`,
        error.stack,
        { documentId, userId },
      );
      throw error;
    }
  }

  /**
   * Soft deletes a document (marks as deleted, schedules permanent deletion)
   */
  private async softDeleteDocument(
    userId: string,
    documentId: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Verify document exists and belongs to user
      const existing = await tx.document.findFirst({
        where: {
          id: documentId,
          userId,
          isDeleted: false, // Don't soft delete already soft-deleted documents
        },
      });

      if (!existing) {
        this.logger.warn(
          `Document ${documentId} not found for user ${userId} or already deleted`,
        );
        throw new NotFoundException('Document not found');
      }

      // 2. Soft delete: mark as deleted with timestamp
      const deletedDocument = await tx.document.update({
        where: { id: documentId },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
        },
      });

      this.logger.log(
        `✅ Document ${documentId} soft deleted (will be permanently deleted after retention period)`,
        { documentId, userId, deletedAt: deletedDocument.deletedAt },
      );

      // Log audit event (async, don't await to avoid blocking)
      this.auditLogService
        .logDelete(documentId, userId, 'SOFT_DELETE', existing as any, ipAddress, userAgent)
        .catch((error) => {
          this.logger.warn(
            `Failed to log audit event for soft delete: ${error.message}`,
          );
        });

      // 3. Schedule background job for permanent deletion after retention period
      // This will be handled by the documents cleanup processor
      const retentionDays = this.configService.get<number>(
        'SOFT_DELETE_RETENTION_DAYS',
        7,
      );
      const deleteAt = new Date();
      deleteAt.setDate(deleteAt.getDate() + retentionDays);

      // Note: The actual scheduling will be done by a scheduled job that runs daily
      // and checks for documents past their retention period

      return { softDeleted: true, deletedAt: deletedDocument.deletedAt };
    });

    return result;
  }

  /**
   * Hard deletes a document (permanently removes from storage and database)
   */
  private async hardDeleteDocument(
    userId: string,
    documentId: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Verify document exists and belongs to user (check both deleted and non-deleted)
      const existing = await tx.document.findFirst({
        where: {
          id: documentId,
          userId,
        },
      });

      if (!existing) {
        this.logger.warn(
          `Document ${documentId} not found for user ${userId}`,
        );
        throw new NotFoundException('Document not found');
      }

      // 2. Attempt to delete files from Supabase Storage (outside transaction)
      // Storage operations cannot be part of database transaction
      let storageDeleted = false;
      try {
        await this.deleteFromSupabaseStorage(existing, userId);
        storageDeleted = true;
        this.logger.log(
          `Successfully deleted files from storage for document ${documentId}`,
        );
      } catch (error) {
        this.logger.error(
          `Storage deletion failed for document ${documentId}: ${error.message}. Will retry in background.`,
          error.stack,
          { documentId, userId },
        );
        // Queue for background cleanup - don't fail the transaction
        await this.storageCleanupService.queueCleanup(
          documentId,
          existing,
          userId,
        );
      }

      // 3. Permanently delete from PostgreSQL database (inside transaction)
      await tx.document.delete({
        where: { id: documentId },
      });

      this.logger.log(
        `✅ Document ${documentId} permanently deleted from database${storageDeleted ? ' and storage' : ' (storage cleanup queued)'}`,
      );

      // Log audit event (async, don't await to avoid blocking)
      this.auditLogService
        .logDelete(documentId, userId, 'HARD_DELETE', existing as any, ipAddress, userAgent)
        .catch((error) => {
          this.logger.warn(
            `Failed to log audit event for hard delete: ${error.message}`,
          );
        });

      return { storageDeleted, hardDeleted: true };
    });

    return result;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to delete document ${documentId}: ${error.message}`,
        error.stack,
        { documentId, userId },
      );
      throw error;
    }
  }

  /**
   * Deletes document files from Supabase Storage
   *
   * @param document - Document record with fileUrl and thumbnailUrl
   * @param userId - User UUID
   */
  private async deleteFromSupabaseStorage(
    document: {
      fileUrl: string;
      thumbnailUrl: string | null;
      id: string;
    },
    userId: string,
  ): Promise<void> {
    if (!this.supabase) {
      this.logger.warn(
        'Supabase client not initialized, skipping Storage deletion',
      );
      return;
    }

    try {
      const filesToDelete: string[] = [];

      // Extract file path from fileUrl
      if (document.fileUrl) {
        const filePath = this.extractStoragePath(document.fileUrl);
        if (filePath) {
          // Validate path before adding
          if (PathValidator.isValidStoragePath(filePath, userId)) {
            filesToDelete.push(filePath);
          } else {
            this.logger.warn(
              `Invalid storage path detected: ${filePath}. Skipping deletion.`,
              { documentId: document.id, userId },
            );
            // Fallback: construct path from userId and documentId
            const fallbackPath = `${userId}/${document.id}.pdf`;
            if (PathValidator.isValidStoragePath(fallbackPath, userId)) {
              filesToDelete.push(fallbackPath);
            }
          }
        } else {
          // Fallback: construct path from userId and documentId
          // Try common formats
          const fallbackPaths = [
            `${userId}/${document.id}.pdf`,
            `${userId}/${document.id}.docx`,
          ];
          for (const fallbackPath of fallbackPaths) {
            if (PathValidator.isValidStoragePath(fallbackPath, userId)) {
              filesToDelete.push(fallbackPath);
            }
          }
        }
      }

      // Extract thumbnail path from thumbnailUrl
      if (document.thumbnailUrl) {
        const thumbPath = this.extractStoragePath(document.thumbnailUrl);
        if (thumbPath) {
          // Validate path before adding
          if (PathValidator.isValidStoragePath(thumbPath, userId)) {
            filesToDelete.push(thumbPath);
          } else {
            this.logger.warn(
              `Invalid thumbnail path detected: ${thumbPath}. Skipping deletion.`,
              { documentId: document.id, userId },
            );
            // Fallback: construct thumbnail path
            const fallbackPath = `${userId}/${document.id}_thumb.jpg`;
            if (PathValidator.isValidStoragePath(fallbackPath, userId)) {
              filesToDelete.push(fallbackPath);
            }
          }
        } else {
          // Fallback: construct thumbnail path
          const fallbackPath = `${userId}/${document.id}_thumb.jpg`;
          if (PathValidator.isValidStoragePath(fallbackPath, userId)) {
            filesToDelete.push(fallbackPath);
          }
        }
      }

      // Delete all files from Supabase Storage
      if (filesToDelete.length > 0) {
        this.logger.log(
          `Deleting ${filesToDelete.length} file(s) from Supabase Storage`,
          { files: filesToDelete },
        );

        const { data, error } = await this.supabase.storage
          .from(this.storageBucket)
          .remove(filesToDelete);

        if (error) {
          this.logger.warn(
            `Some files may not exist in Storage: ${error.message}`,
            { error: error.message, files: filesToDelete },
          );
          // Don't throw - continue with database deletion even if storage deletion fails
        } else {
          this.logger.log(
            `✅ Successfully deleted ${data?.length || 0} file(s) from Supabase Storage`,
            { deletedFiles: data },
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to delete files from Supabase Storage: ${error.message}`,
        error.stack,
      );
      // Don't throw - continue with database deletion even if storage deletion fails
      // This ensures database consistency even if storage cleanup fails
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

