// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { DocumentsModule } from './documents/documents.module';
import { ProfilesModule } from './profiles/profiles.module';
import { StorageModule } from './storage/storage.module';
import { AuditModule } from './audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      cache: true,
    }),
    ScheduleModule.forRoot(),

    // Robust Throttler configuration:
    // - parse env as numbers (configService.get may return string)
    // - provide safe defaults
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        // Guard against string values in env
        const ttlRaw = configService.get<string | number | undefined>(
          'RATE_LIMIT_TTL',
        );
        const limitRaw = configService.get<string | number | undefined>(
          'RATE_LIMIT_DEFAULT',
        );

        const ttl = Number(ttlRaw ?? 60);
        const limit = Number(limitRaw ?? 10);

        // Ensure we always pass valid numbers to the module
        // Return type must match ThrottlerModuleOptions
        return {
          throttlers: [
            {
              ttl: Number.isFinite(ttl) && ttl > 0 ? ttl : 60,
              limit: Number.isFinite(limit) && limit > 0 ? limit : 10,
            },
          ],
        };
      },
      inject: [ConfigService],
    }),

    PrismaModule,
    UsersModule,
    DocumentsModule,
    ProfilesModule,
    StorageModule,
    AuditModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Provide the Throttler guard only via APP_GUARD (do not instantiate the guard again in main.ts)
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },

    // Global logging interceptor & exception filter
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
