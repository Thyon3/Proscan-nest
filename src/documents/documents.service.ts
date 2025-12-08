import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { Prisma } from '@prisma/client';

/**
 * Documents Service - Handles document CRUD operations
 * Manages document metadata in PostgreSQL with Supabase Storage URLs
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(private readonly prisma: PrismaService) {}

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
   * @returns Updated document
   */
  async updateDocument(
    userId: string,
    documentId: string,
    data: UpdateDocumentDto,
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

      const [documents, total] = await Promise.all([
        this.prisma.document.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        this.prisma.document.count({
          where: { userId },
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
   * Deletes a document
   *
   * @param userId - User UUID
   * @param documentId - Document UUID
   */
  async deleteDocument(userId: string, documentId: string) {
    try {
      this.logger.log(`Deleting document ${documentId} for user ${userId}`);

      // Verify document exists and belongs to user
      const existing = await this.prisma.document.findFirst({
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

      await this.prisma.document.delete({
        where: { id: documentId },
      });

      this.logger.log(`Document ${documentId} deleted successfully`);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to delete document ${documentId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}

