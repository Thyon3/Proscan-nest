import {
  Controller,
  Post,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  UnauthorizedException,
  BadRequestException,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from './users.service';
import { SupabaseWebhookDto } from './dto/supabase-webhook.dto';
import { CreateProfileDto } from './dto/create-profile.dto';
import { verifySupabaseSignature } from '../common/utils/webhook-verification.util';

/**
 * Users Controller - Handles user-related HTTP requests
 * Includes webhook endpoint for Supabase user synchronization
 */
@Controller('users')
export class UsersController {
  private readonly logger = new Logger(UsersController.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Webhook endpoint for Supabase user events
   * Handles INSERT and UPDATE events from Supabase auth.users table
   *
   * @param payload - Webhook payload from Supabase
   * @param signature - Webhook signature for verification
   * @returns Success response
   */
  @Post('webhooks/supabase-user')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async handleSupabaseUser(
    @Body() payload: SupabaseWebhookDto,
    @Headers('x-supabase-signature') signature?: string,
  ) {
    this.logger.log(`Received Supabase webhook: ${payload.type}`);

    // Verify webhook signature in production
    if (process.env.NODE_ENV === 'production') {
      const webhookSecret = this.configService.get<string>(
        'SUPABASE_WEBHOOK_SECRET',
      );

      if (!webhookSecret) {
        this.logger.error('SUPABASE_WEBHOOK_SECRET not configured');
        throw new UnauthorizedException('Webhook secret not configured');
      }

      const isValid = verifySupabaseSignature(
        payload,
        signature,
        webhookSecret,
      );

      if (!isValid) {
        this.logger.warn('Invalid webhook signature');
        throw new UnauthorizedException('Invalid webhook signature');
      }
    } else {
      this.logger.warn(
        'Webhook signature verification skipped in development mode',
      );
    }

    // Extract user data from payload
    const user = payload.record || payload.new_record;

    if (!user) {
      this.logger.warn('No user record found in webhook payload');
      throw new BadRequestException('No user record found in payload');
    }

    // Handle different event types
    switch (payload.type) {
      case 'INSERT':
      case 'UPDATE':
        await this.handleUserUpsert(user);
        break;

      case 'DELETE':
        this.logger.log(`User deletion event received for: ${user.id}`);
        // Note: We might want to soft-delete or handle deletion differently
        // For now, we'll just log it
        break;

      default:
        this.logger.warn(`Unhandled webhook event type: ${payload.type}`);
    }

    return {
      success: true,
      message: 'Webhook processed successfully',
      event: payload.type,
    };
  }

  /**
   * Handles user insert/update from Supabase webhook
   *
   * @param user - User record from Supabase
   */
  private async handleUserUpsert(user: SupabaseWebhookDto['record']) {
    if (!user) {
      throw new BadRequestException('Invalid user record');
    }

    // Extract user metadata (name, avatar, etc.)
    const metadata = user.user_metadata || user.raw_user_meta_data || {};
    const fullName = metadata.full_name || metadata.name || undefined;
    const avatarUrl = metadata.avatar_url || metadata.picture || undefined;

    const profileData: CreateProfileDto = {
      id: user.id,
      email: user.email || undefined,
      fullName: fullName,
      avatarUrl: avatarUrl,
    };

    try {
      await this.usersService.createOrUpdateProfile(profileData);
      this.logger.log(`Successfully synced user profile: ${user.id}`);
    } catch (error) {
      this.logger.error(
        `Failed to sync user profile ${user.id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Manual profile sync endpoint (for testing or manual triggers)
   * Requires authentication in production
   *
   * @param dto - Profile data
   * @returns Created or updated profile
   */
  @Post('sync-profile')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async syncProfile(@Body() dto: CreateProfileDto) {
    this.logger.log(`Manual profile sync requested for user: ${dto.id}`);

    // In production, add authentication guard here
    // @UseGuards(JwtAuthGuard)

    return this.usersService.createOrUpdateProfile(dto);
  }
}
