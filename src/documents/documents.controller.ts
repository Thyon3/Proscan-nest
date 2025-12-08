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
} from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { SyncDocumentsDto } from './dto/sync-documents.dto';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

/**
 * Documents Controller - Handles document HTTP requests
 * All endpoints require Supabase JWT authentication
 */
@Controller('documents')
@UseGuards(SupabaseAuthGuard)
export class DocumentsController {
  private readonly logger = new Logger(DocumentsController.name);

  constructor(private readonly documentsService: DocumentsService) {}

  /**
   * Creates a new document
   * POST /api/documents
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createDocument(
    @CurrentUser() user: { id: string },
    @Body() createDto: CreateDocumentDto,
  ) {
    this.logger.log(
      `📝 Creating document ${createDto.id} for user ${user.id}`,
    );
    this.logger.debug('Document creation request', {
      id: createDto.id,
      title: createDto.title,
      format: createDto.format,
      pageCount: createDto.pageCount,
      scanMode: createDto.scanMode,
      colorProfile: createDto.colorProfile,
      hasTextContent: !!createDto.textContent,
      tagsCount: createDto.tags?.length || 0,
      metadataCount: createDto.metadata ? Object.keys(createDto.metadata).length : 0,
      fileUrl: createDto.fileUrl.substring(0, 50) + '...',
    });
    return this.documentsService.createDocument(user.id, createDto);
  }

  /**
   * Updates an existing document
   * PUT /api/documents/:id
   */
  @Put(':id')
  async updateDocument(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
    @Body() updateDto: UpdateDocumentDto,
  ) {
    this.logger.log(`Updating document ${documentId} for user ${user.id}`);
    return this.documentsService.updateDocument(user.id, documentId, updateDto);
  }

  /**
   * Gets all documents for the authenticated user
   * GET /api/documents?page=0&pageSize=20
   */
  @Get()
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
   * Gets documents updated since a timestamp (for sync)
   * GET /api/documents/sync?since=2024-01-01T00:00:00Z
   */
  @Get('sync')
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
  async getDocumentById(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
  ) {
    this.logger.log(`Getting document ${documentId} for user ${user.id}`);
    return this.documentsService.getDocumentById(user.id, documentId);
  }

  /**
   * Deletes a document
   * DELETE /api/documents/:id
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteDocument(
    @CurrentUser() user: { id: string },
    @Param('id') documentId: string,
  ) {
    this.logger.log(`Deleting document ${documentId} for user ${user.id}`);
    await this.documentsService.deleteDocument(user.id, documentId);
  }
}

