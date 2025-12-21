import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageCleanupService } from './storage-cleanup.service';
import { StorageCleanupProcessor } from './storage-cleanup.processor';
import { StorageQuotaService } from './storage-quota.service';
import { StorageQuotaController } from './storage-quota.controller';
import { DeadLetterQueueService } from './dead-letter-queue.service';
import { DeadLetterQueueScheduler } from './dead-letter-queue.scheduler';
import { PrismaModule } from '../prisma/prisma.module';

/**
 * Storage Module - Handles background storage cleanup jobs, quota management, and DLQ
 */
@Module({
  imports: [
    PrismaModule,
    // Register storage-cleanup queue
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
    // Register dead letter queue
    BullModule.registerQueueAsync({
      name: 'dead-letter-queue',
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
  controllers: [StorageQuotaController],
  providers: [
    StorageCleanupService,
    StorageCleanupProcessor,
    StorageQuotaService,
    DeadLetterQueueService,
    DeadLetterQueueScheduler,
  ],
  exports: [StorageCleanupService, StorageQuotaService, DeadLetterQueueService],
})
export class StorageModule {}

