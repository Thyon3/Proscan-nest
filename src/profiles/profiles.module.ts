import { Module } from '@nestjs/common';
import { ProfilesService } from './profiles.service';
import { ProfilesController } from './profiles.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { ConfigModule } from '@nestjs/config';

/**
 * Profiles Module - Manages user profile operations.
 *
 * Provides:
 * - Profile fetching (GET /profiles/me)
 * - Profile updating (PATCH /profiles/me)
 * - JWT authentication via SupabaseAuthGuard
 */
@Module({
  imports: [PrismaModule, ConfigModule],
  controllers: [ProfilesController],
  providers: [ProfilesService],
  exports: [ProfilesService],
})
export class ProfilesModule {}

