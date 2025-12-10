import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { AuditModule } from '../audit/audit.module';
import { DocumentsCleanupProcessor } from './documents-cleanup.processor';
import { DocumentsCleanupScheduler } from './documents-cleanup.scheduler';

/**
 * Documents Module - Manages document CRUD operations
 */
@Module({
  imports: [PrismaModule, StorageModule, AuditModule],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    DocumentsCleanupProcessor,
    DocumentsCleanupScheduler,
  ],
  exports: [DocumentsService],
})
export class DocumentsModule {}

