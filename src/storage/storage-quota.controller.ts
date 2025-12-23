import { Controller, Get, UseGuards, Logger } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { StorageQuotaService } from './storage-quota.service';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Storage Quota Controller
 * Provides endpoints for checking storage quota status
 */
@ApiTags('storage')
@ApiBearerAuth('JWT-auth')
@Controller('storage/quota')
@UseGuards(SupabaseAuthGuard, ThrottlerGuard)
export class StorageQuotaController {
  private readonly logger = new Logger(StorageQuotaController.name);

  constructor(private readonly quotaService: StorageQuotaService) {}

  /**
   * Gets current user's storage quota status
   * GET /api/storage/quota
   */
  @Get()
  @ApiOperation({ summary: 'Get storage quota status' })
  @ApiResponse({
    status: 200,
    description: 'Quota status retrieved successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getQuotaStatus(@CurrentUser() user: { id: string }) {
    this.logger.log(`Getting quota status for user ${user.id}`);

    const status = await this.quotaService.getQuotaStatus(user.id);

    return {
      ...status,
      usageFormatted: StorageQuotaService.formatBytes(status.usage),
      limitFormatted: StorageQuotaService.formatBytes(status.limit),
      remainingFormatted: StorageQuotaService.formatBytes(
        status.remainingBytes,
      ),
    };
  }
}
