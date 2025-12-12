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
import { SearchSuggestionsDto } from './dto/search-suggestions.dto';
import { Prisma } from '@prisma/client';
import { StorageCleanupService } from '../storage/storage-cleanup.service';
import { AuditLogService } from '../audit/audit-log.service';
import { PathValidator } from '../common/utils/path-validator.util';
import { InputSanitizer } from '../common/utils/input-sanitizer.util';
import { FileValidator } from '../common/utils/file-validator.util';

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
   * @param ipAddress - Optional IP address for audit logging
   * @param userAgent - Optional user agent for audit logging
   * @returns Created document
   */
  async createDocument(
    userId: string,
    data: CreateDocumentDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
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
        return this.updateDocument(
          userId,
          data.id,
          {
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
          },
          ipAddress,
          userAgent,
        );
      }

      // Verify user exists
      const user = await this.prisma.profile.findUnique({
        where: { id: userId },
      });

      if (!user) {
        this.logger.warn(`User ${userId} not found`);
        throw new NotFoundException(`User with ID ${userId} not found`);
      }

      // Sanitize inputs before database operations
      const sanitizedTitle = InputSanitizer.sanitizeString(data.title);
      const sanitizedTextContent = data.textContent
        ? InputSanitizer.sanitizeString(data.textContent, true) // Allow newlines for text content
        : null;
      const sanitizedTags = InputSanitizer.sanitizeStringArray(data.tags);
      const sanitizedMetadata = InputSanitizer.sanitizeObject(data.metadata);

      // Create document with all metadata fields
      const document = await this.prisma.document.create({
        data: {
          id: data.id,
          userId,
          title: sanitizedTitle,
          fileUrl: data.fileUrl,
          thumbnailUrl: data.thumbnailUrl || null,
          format: data.format,
          pageCount: data.pageCount,
          scanMode: data.scanMode,
          colorProfile: data.colorProfile || 'color',
          textContent: sanitizedTextContent,
          tags: sanitizedTags as Prisma.InputJsonValue,
          metadata: sanitizedMetadata as Prisma.InputJsonValue,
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
        ipAddress: ipAddress || 'unknown',
        userAgent: userAgent || 'unknown',
      } as any);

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

      // Validate file URL if provided
      if (data.fileUrl !== undefined) {
        FileValidator.validateFileUrl(
          data.fileUrl,
          (data.format || existing.format) as 'pdf' | 'docx',
        );
      }

      // Sanitize inputs before database operations

      // Build update data (only include provided fields)
      const updateData: Prisma.DocumentUpdateInput = {
        updatedAt: new Date(),
      };

      if (data.title !== undefined)
        updateData.title = InputSanitizer.sanitizeString(data.title);
      if (data.fileUrl !== undefined) updateData.fileUrl = data.fileUrl;
      if (data.thumbnailUrl !== undefined)
        updateData.thumbnailUrl = data.thumbnailUrl || null;
      if (data.format !== undefined) updateData.format = data.format;
      if (data.pageCount !== undefined) updateData.pageCount = data.pageCount;
      if (data.scanMode !== undefined) updateData.scanMode = data.scanMode;
      if (data.colorProfile !== undefined)
        updateData.colorProfile = data.colorProfile;
      if (data.textContent !== undefined)
        updateData.textContent = data.textContent
          ? InputSanitizer.sanitizeString(data.textContent, true) // Allow newlines
          : null;
      if (data.tags !== undefined)
        updateData.tags = InputSanitizer.sanitizeStringArray(
          data.tags,
        ) as Prisma.InputJsonValue;
      if (data.metadata !== undefined)
        updateData.metadata = InputSanitizer.sanitizeObject(
          data.metadata,
        ) as Prisma.InputJsonValue;

      const document = await this.prisma.document.update({
        where: { id: documentId },
        data: updateData,
      });

      // Log audit event
      await this.auditLogService.logUpdate(
        documentId,
        userId,
        existing as any,
        document as any,
        ipAddress || 'unknown',
        userAgent || 'unknown',
      );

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

      const queryStartTime = Date.now();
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
      const queryDuration = Date.now() - queryStartTime;

      // Log query performance
      this.logger.debug('Get user documents query', {
        userId,
        page,
        pageSize,
        total,
        resultsCount: documents.length,
        queryDurationMs: queryDuration,
      });

      // Log slow queries (>500ms for list queries)
      if (queryDuration > 500) {
        this.logger.warn('Slow query detected in getUserDocuments', {
          userId,
          durationMs: queryDuration,
          total,
        });
      }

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

      // Add full-text search query filter using PostgreSQL tsvector
      let fullTextSearchIds: string[] = [];
      if (searchDto.q && searchDto.q.trim().length > 0) {
        const query = searchDto.q.trim();
        // Use PostgreSQL full-text search for better performance and relevance
        try {
          // Convert query to tsquery format (handles multiple words)
          const tsQuery = query
            .split(/\s+/)
            .filter((word) => word.length > 0)
            .map((word) => word.replace(/[^\w]/g, ''))
            .filter((word) => word.length > 0)
            .join(' & ');

          if (tsQuery.length > 0) {
            // Use raw query for full-text search
            const fullTextResults = await this.prisma.$queryRaw<
              Array<{ id: string; rank: number }>
            >`
              SELECT 
                id,
                ts_rank(search_vector, plainto_tsquery('english', ${tsQuery})) as rank
              FROM documents
              WHERE 
                "userId" = ${userId}::uuid
                AND "is_deleted" = false
                AND search_vector @@ plainto_tsquery('english', ${tsQuery})
              ORDER BY rank DESC
              LIMIT 1000
            `;

            fullTextSearchIds = fullTextResults.map((r) => r.id);
            this.logger.debug('Full-text search results', {
              query,
              tsQuery,
              resultCount: fullTextSearchIds.length,
            });
          }
        } catch (error) {
          this.logger.warn(
            'Full-text search failed, falling back to simple search',
            error,
          );
          // Fallback to simple search if full-text search fails
          where.OR = [
            { title: { contains: query, mode: 'insensitive' } },
            { textContent: { contains: query, mode: 'insensitive' } },
            // Note: JSON array search in Prisma is limited, using textContent as fallback
          ];
        }
      }

      // If full-text search found results, filter by those IDs
      if (fullTextSearchIds.length > 0) {
        where.id = { in: fullTextSearchIds };
      } else if (searchDto.q && searchDto.q.trim().length > 0 && !where.OR) {
        // Fallback to simple search if full-text search didn't run
        const query = searchDto.q.trim();
        where.OR = [
          { title: { contains: query, mode: 'insensitive' } },
          { textContent: { contains: query, mode: 'insensitive' } },
          // Note: JSON array search in Prisma is limited, using textContent as fallback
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
      // If full-text search was used, maintain relevance order
      const queryStartTime = Date.now();
      let documents;
      let total;

      if (fullTextSearchIds.length > 0) {
        // Maintain full-text search relevance order
        const orderedIds = fullTextSearchIds.slice(skip, skip + take);
        const allDocuments = await this.prisma.document.findMany({
          where: {
            ...where,
            id: { in: fullTextSearchIds },
          },
        });

        // Reorder documents to match full-text search relevance
        const documentMap = new Map(allDocuments.map((d) => [d.id, d]));
        documents = orderedIds
          .map((id) => documentMap.get(id))
          .filter((d): d is NonNullable<typeof d> => d !== undefined);

        total = fullTextSearchIds.length;
      } else {
        [documents, total] = await Promise.all([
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
      }

      const queryDuration = Date.now() - queryStartTime;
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
        queryDurationMs: queryDuration,
      });

      // Log slow queries (>1 second)
      if (queryDuration > 1000) {
        this.logger.warn('Slow query detected', {
          userId,
          query: searchDto.q,
          durationMs: queryDuration,
          total,
        });
      }

      // Log audit event for search (async, don't await to avoid blocking)
      this.auditLogService
        .logSearch(
          userId,
          searchDto.q,
          {
            scanMode: searchDto.scanMode,
            sortBy,
            order,
            page,
            pageSize,
          },
          total,
        )
        .catch((error) => {
          // Don't fail search if audit logging fails
          this.logger.warn('Failed to log search audit event', { error: error.message });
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
   * Gets search suggestions/autocomplete based on query
   *
   * @param userId - User UUID
   * @param suggestionsDto - Suggestions parameters
   * @returns Array of search suggestions
   */
  async getSearchSuggestions(
    userId: string,
    suggestionsDto: SearchSuggestionsDto,
  ) {
    try {
      const query = suggestionsDto.q.trim().toLowerCase();
      const limit = suggestionsDto.limit ?? 10;

      if (query.length < 1) {
        return [];
      }

      // Get suggestions from document titles, tags, and scan modes
      const suggestions = new Set<string>();

      // Search in titles (most relevant)
      const titleMatches = await this.prisma.document.findMany({
        where: {
          userId,
          isDeleted: false,
          title: {
            contains: query,
            mode: 'insensitive',
          },
        },
        select: {
          title: true,
        },
        take: limit * 2, // Get more to filter unique
        orderBy: {
          createdAt: 'desc',
        },
      });

      // Extract unique title words/phrases that match
      titleMatches.forEach((doc) => {
        const words = doc.title.toLowerCase().split(/\s+/);
        words.forEach((word) => {
          if (word.startsWith(query) && word.length > query.length) {
            suggestions.add(word);
          }
        });
        // Also add full title if it contains query
        if (doc.title.toLowerCase().includes(query)) {
          suggestions.add(doc.title);
        }
      });

      // Search in tags
      const tagMatches = await this.prisma.$queryRaw<Array<{ tag: string }>>`
        SELECT DISTINCT tag.value::text as tag
        FROM documents,
        jsonb_array_elements_text(tags) as tag
        WHERE 
          "userId" = ${userId}::uuid
          AND "is_deleted" = false
          AND LOWER(tag.value::text) LIKE ${`%${query}%`}
        LIMIT ${limit}
      `;

      tagMatches.forEach((match) => {
        if (match.tag.toLowerCase().startsWith(query)) {
          suggestions.add(match.tag);
        }
      });

      // Convert to array, sort by relevance (exact matches first, then length)
      const suggestionsArray = Array.from(suggestions)
        .filter((s) => s.length >= query.length)
        .sort((a, b) => {
          const aStarts = a.toLowerCase().startsWith(query) ? 0 : 1;
          const bStarts = b.toLowerCase().startsWith(query) ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return a.length - b.length;
        })
        .slice(0, limit);

      this.logger.debug('Search suggestions generated', {
        userId,
        query,
        suggestionsCount: suggestionsArray.length,
      });

      return suggestionsArray;
    } catch (error) {
      this.logger.error(
        `Failed to get search suggestions for user ${userId}: ${error.message}`,
        error.stack,
        { query: suggestionsDto.q },
      );
      // Return empty array on error (non-blocking)
      return [];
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
    try {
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

