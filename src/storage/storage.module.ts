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
  providers: [StorageCleanupService, StorageCleanupProcessor],
  exports: [StorageCleanupService],
})
export class StorageModule {}

