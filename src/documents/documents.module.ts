import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { AuditModule } from '../audit/audit.module';
// Import processor - it must be in providers for dependency injection to work
import { DocumentsCleanupProcessor } from './documents-cleanup.processor';
import { DocumentsCleanupScheduler } from './documents-cleanup.scheduler';

/**
 * Documents Module - Manages document CRUD operations
 */
@Module({
  imports: [
    PrismaModule,
    StorageModule,
    AuditModule,
    // Register the documents-cleanup queue in this module since it's used here
    BullModule.registerQueueAsync({
      name: 'documents-cleanup',
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get<string>('REDIS_HOST', 'localhost'),
          port: configService.get<number>('REDIS_PORT', 6379),
          password: configService.get<string>('REDIS_PASSWORD'),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    // DocumentsCleanupProcessor must be in providers for dependency injection
    // Processor uses manual registration in onModuleInit() to prevent duplicate handler errors
    // IMPORTANT: This processor must be provided only once to avoid duplicate handler registration
    // Do not export this processor or import DocumentsModule multiple times
    DocumentsCleanupProcessor,
    DocumentsCleanupScheduler,
  ],
  exports: [DocumentsService],
})
export class DocumentsModule {}

