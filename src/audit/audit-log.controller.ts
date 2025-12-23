import {
  Controller,
  Get,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
  ParseIntPipe,
  DefaultValuePipe,
  ForbiddenException,
} from '@nestjs/common';
import { AuditLogService } from './audit-log.service';
import type { AuditAction } from './audit-log.service';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

/**
 * Audit Log Controller - Admin-only endpoint for querying audit logs
 *
 * Note: In production, add an admin role check to SupabaseAuthGuard
 * or create a separate AdminGuard that verifies user has admin privileges
 */
@Controller('audit-logs')
@UseGuards(SupabaseAuthGuard)
export class AuditLogController {
  private readonly logger = new Logger(AuditLogController.name);

  constructor(private readonly auditLogService: AuditLogService) {}

  /**
   * Gets audit logs for a specific document (admin only)
   * GET /api/audit-logs/document/:documentId?limit=50
   */
  @Get('document/:documentId')
  @HttpCode(HttpStatus.OK)
  async getDocumentAuditLogs(
    @CurrentUser() user: { id: string },
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('documentId') documentId: string,
  ) {
    // TODO: Add admin role check
    // if (!user.isAdmin) {
    //   throw new ForbiddenException('Admin access required');
    // }

    this.logger.log(`Getting audit logs for document ${documentId}`);
    return this.auditLogService.getDocumentAuditLogs(documentId, limit);
  }

  /**
   * Gets audit logs for a specific user (admin only)
   * GET /api/audit-logs/user/:userId?limit=50
   */
  @Get('user/:userId')
  @HttpCode(HttpStatus.OK)
  async getUserAuditLogs(
    @CurrentUser() user: { id: string },
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('userId') userId: string,
  ) {
    // TODO: Add admin role check
    // if (!user.isAdmin) {
    //   throw new ForbiddenException('Admin access required');
    // }

    this.logger.log(`Getting audit logs for user ${userId}`);
    return this.auditLogService.getUserAuditLogs(userId, limit);
  }

  /**
   * Gets all audit logs with filtering (admin only)
   * GET /api/audit-logs?limit=100&offset=0&action=CREATE&userId=uuid
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  async getAllAuditLogs(
    @CurrentUser() user: { id: string },
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
    @Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number,
    @Query('action') action?: AuditAction,
    @Query('userId') userId?: string,
  ) {
    // TODO: Add admin role check
    // if (!user.isAdmin) {
    //   throw new ForbiddenException('Admin access required');
    // }

    this.logger.log('Getting all audit logs', {
      limit,
      offset,
      action,
      userId,
    });
    return this.auditLogService.getAllAuditLogs(limit, offset, action, userId);
  }
}
