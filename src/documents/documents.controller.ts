import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
  ParseIntPipe,
  DefaultValuePipe,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { SyncDocumentsDto } from './dto/sync-documents.dto';
import { SearchDocumentsDto } from './dto/search-documents.dto';
import { SearchSuggestionsDto } from './dto/search-suggestions.dto';
import { BulkDeleteDocumentsDto } from './dto/bulk-delete-documents.dto';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ThrottlerGuard, Throttle, SkipThrottle } from '@nestjs/throttler';
import { RequestSignatureGuard } from '../common/guards/request-signature.guard';

/**
 * Documents Controller - Handles document HTTP requests
 * All endpoints require Supabase JWT authentication
 */
@ApiTags('documents')
@ApiBearerAuth('JWT-auth')
@Controller('documents')
@UseGuards(SupabaseAuthGuard, ThrottlerGuard)
export class DocumentsController {
  private readonly logger = new Logger(DocumentsController.name);

  constructor(private readonly documentsService: DocumentsService) {}

  /**
   * Creates a new document
   * POST /api/documents
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new document' })
  @ApiResponse({ status: 201, description: 'Document created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing JWT token',
  })
  async createDocument(
    @CurrentUser() user: { id: string },
    @Body() createDto: CreateDocumentDto,
    @Req() req: Request,
  ) {
    this.logger.log(`📝 Creating document ${createDto.id} for user ${user.id}`);

    // Defensive logging: Log document creation details (without sensitive data)
    this.logger.debug('Document creation request', {
      id: createDto.id,
      title: createDto.title,
      format: createDto.format,
      pageCount: createDto.pageCount,
      scanMode: createDto.scanMode,
      colorProfile: createDto.colorProfile,
      hasTextContent: !!createDto.textContent,
      tagsCount: createDto.tags?.length || 0,
      metadataCount: createDto.metadata
        ? Object.keys(createDto.metadata).length
        : 0,
      fileUrl: createDto.fileUrl.substring(0, 50) + '...',
      timestamp: new Date().toISOString(),
    });

    const ipAddress =
      req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    try {
      const result = await this.documentsService.createDocument(
        user.id,
        createDto,
        ipAddress as string,
        userAgent,
      );

      this.logger.log(`✅ Document ${createDto.id} created successfully`);
      return result;
    } catch (error) {
      // Enhanced error logging for debugging validation/persistence issues
      this.logger.error(`❌ Failed to create document ${createDto.id}`, {
        error: error.message,
        userId: user.id,
        scanMode: createDto.scanMode,
        format: createDto.format,
        stack: error.stack?.split('\n').slice(0, 3).join('\n'), // First 3 lines
      });
      throw error;
    }
  }

  /**
   * Updates an existing document
   * PUT /api/documents/:id
   * Requires request signature for security
   */
  @Put(':id')
  @UseGuards(RequestSignatureGuard)
  @Throttle({ default: { limit: 20, ttl: 60000 } }) // 20 updates per minute
  @ApiOperation({ summary: 'Update an existing document' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 200, description: 'Document updated successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 400, description: 'Invalid request signature' })
  async updateDocument(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
    @Body() updateDto: UpdateDocumentDto,
    @Req() req: Request,
  ) {
    this.logger.log(`Updating document ${documentId} for user ${user.id}`);

    const ipAddress =
      req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    return this.documentsService.updateDocument(
      user.id,
      documentId,
      updateDto,
      ipAddress as string,
      userAgent,
    );
  }

  /**
   * Gets all documents for the authenticated user
   * GET /api/documents?page=0&pageSize=20
   */
  @Get()
  @ApiOperation({ summary: 'Get all documents for the authenticated user' })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (0-indexed)',
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: Number,
    description: 'Number of items per page',
  })
  @ApiResponse({ status: 200, description: 'List of documents' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getUserDocuments(
    @CurrentUser() user: { id: string },
    @Query('page', new DefaultValuePipe(0), ParseIntPipe) page: number,
    @Query('pageSize', new DefaultValuePipe(20), ParseIntPipe)
    pageSize: number,
  ) {
    this.logger.log(`Getting documents for user ${user.id} (page ${page})`);
    return this.documentsService.getUserDocuments(user.id, page, pageSize);
  }

  /**
   * Searches documents with query, filtering, sorting, and pagination
   * GET /api/documents/search?q=query&scanMode=document&sortBy=date&order=desc&page=0&pageSize=20
   */
  @Get('search')
  @ApiOperation({
    summary: 'Search documents with query, filtering, sorting, and pagination',
  })
  @ApiResponse({ status: 200, description: 'Search results' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async searchDocuments(
    @CurrentUser() user: { id: string },
    @Query() searchDto: SearchDocumentsDto,
    @Req() req: Request,
  ) {
    this.logger.log(`Searching documents for user ${user.id}`, {
      query: searchDto.q,
      scanMode: searchDto.scanMode,
      sortBy: searchDto.sortBy,
      order: searchDto.order,
      page: searchDto.page,
      pageSize: searchDto.pageSize,
    });
    // IP and user agent are logged in the service method
    return this.documentsService.searchDocuments(user.id, searchDto);
  }

  /**
   * Gets search suggestions/autocomplete
   * GET /api/documents/search/suggestions?q=query&limit=10
   */
  @Get('search/suggestions')
  @ApiOperation({ summary: 'Get search suggestions/autocomplete' })
  @ApiResponse({ status: 200, description: 'Search suggestions' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getSearchSuggestions(
    @CurrentUser() user: { id: string },
    @Query() suggestionsDto: SearchSuggestionsDto,
  ) {
    this.logger.debug(`Getting search suggestions for user ${user.id}`, {
      query: suggestionsDto.q,
    });
    return this.documentsService.getSearchSuggestions(user.id, suggestionsDto);
  }

  /**
   * Gets documents updated since a timestamp (for sync)
   * GET /api/documents/sync?since=2024-01-01T00:00:00Z
   */
  @Get('sync')
  @ApiOperation({
    summary: 'Get documents updated since a timestamp (for sync)',
  })
  @ApiResponse({
    status: 200,
    description: 'List of documents updated since timestamp',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async syncDocuments(
    @CurrentUser() user: { id: string },
    @Query() syncDto: SyncDocumentsDto,
  ) {
    this.logger.log(
      `Syncing documents for user ${user.id} since ${syncDto.since || 'beginning'}`,
    );
    return this.documentsService.getDocumentsSince(user.id, syncDto.since);
  }

  /**
   * Gets a single document by ID
   * GET /api/documents/:id
   */
  @Get(':id')
  @ApiOperation({ summary: 'Get a single document by ID' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiResponse({ status: 200, description: 'Document details' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getDocumentById(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
  ) {
    this.logger.log(`Getting document ${documentId} for user ${user.id}`);
    return this.documentsService.getDocumentById(user.id, documentId);
  }

  /**
   * Bulk deletes multiple documents
   * POST /api/documents/bulk-delete
   * Bypasses throttling to allow bulk operations
   * Requires request signature for security
   */
  @Post('bulk-delete')
  @UseGuards(RequestSignatureGuard)
  @SkipThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk delete multiple documents' })
  @ApiResponse({
    status: 200,
    description: 'Bulk delete completed',
    schema: {
      example: {
        deletedCount: 12,
        failedCount: 0,
        failedDocuments: [],
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'One or more documents do not belong to user' })
  async bulkDeleteDocuments(
    @CurrentUser() user: { id: string },
    @Body() bulkDeleteDto: BulkDeleteDocumentsDto,
    @Req() req: Request,
  ) {
    this.logger.log(
      `Bulk deleting ${bulkDeleteDto.documentIds.length} documents for user ${user.id}`,
    );

    const ipAddress =
      req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await this.documentsService.bulkDeleteDocuments(
      user.id,
      bulkDeleteDto.documentIds,
      bulkDeleteDto.hardDelete ?? true,
      ipAddress as string,
      userAgent,
    );

    this.logger.log(
      `✅ Bulk delete completed: ${result.deletedCount} deleted, ${result.failedCount} failed`,
    );

    return result;
  }

  /**
   * Deletes a document
   * DELETE /api/documents/:id?hardDelete=false
   *
   * Query parameters:
   * - hardDelete: If true, permanently deletes. If false (default), soft deletes.
   * Requires request signature for security
   */
  @Delete(':id')
  @UseGuards(RequestSignatureGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 deletes per minute
  @ApiOperation({ summary: 'Delete a document (soft or hard delete)' })
  @ApiParam({ name: 'id', description: 'Document UUID' })
  @ApiQuery({
    name: 'hardDelete',
    required: false,
    type: Boolean,
    description:
      'If true, permanently deletes. If false (default), soft deletes.',
  })
  @ApiResponse({ status: 200, description: 'Document deleted successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 400, description: 'Invalid request signature' })
  async deleteDocument(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
    @Req() req: Request,
    @Query('hardDelete') hardDelete?: string,
  ) {
    const isHardDelete = hardDelete === 'true' || hardDelete === '1';

    this.logger.log(
      `${isHardDelete ? 'Hard deleting' : 'Soft deleting'} document ${documentId} for user ${user.id}`,
    );

    const ipAddress =
      req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await this.documentsService.deleteDocument(
      user.id,
      documentId,
      isHardDelete,
      ipAddress as string,
      userAgent,
    );

    if (isHardDelete) {
      // Hard delete returns 204 No Content
      return;
    } else {
      // Soft delete returns 200 with message
      const softDeleteResult = result as {
        softDeleted: boolean;
        deletedAt: Date | null;
      };
      return {
        message:
          'Document soft deleted. It will be permanently deleted after the retention period.',
        deletedAt: softDeleteResult.deletedAt,
      };
    }
  }
}
