import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageCleanupService } from './storage-cleanup.service';
import { StorageCleanupProcessor } from './storage-cleanup.processor';
import { PrismaModule } from '../prisma/prisma.module';

/**
 * Storage Module - Handles background storage cleanup jobs
 */
@Module({
  imports: [
    PrismaModule,
    // Only register storage-cleanup queue here (documents-cleanup moved to DocumentsModule)
    BullModule.registerQueueAsync({
      name: 'storage-cleanup',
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
  providers: [
    StorageCleanupService,
    // StorageCleanupProcessor must be in providers for dependency injection
    // Processor uses manual registration in onModuleInit() to prevent duplicate handler errors
    // IMPORTANT: This processor must be provided only once to avoid duplicate handler registration
    // Do not export this processor or import StorageModule multiple times
    StorageCleanupProcessor,
  ],
  exports: [StorageCleanupService],
})
export class StorageModule {}

