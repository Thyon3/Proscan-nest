import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Supabase JWT Authentication Guard with Automatic User Sync
 * 
 * Production-ready features:
 * - Verifies Supabase JWT tokens
 * - Automatically syncs authenticated users to backend database
 * - Ensures user profile exists before allowing access
 * - Maintains security by trusting JWT, not client data
 * - Comprehensive logging for audit trail
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly logger = new Logger(SupabaseAuthGuard.name);
  private supabase: SupabaseClient;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !supabaseAnonKey) {
      this.logger.error('SUPABASE_URL or SUPABASE_ANON_KEY not configured');
      throw new Error('Supabase configuration missing');
    }

    this.supabase = createClient(supabaseUrl, supabaseAnonKey);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    let authHeader: unknown = request.headers.authorization;

    if (Array.isArray(authHeader)) {
      authHeader = authHeader[0];
    }

    if (typeof authHeader !== 'string' || !authHeader) {
      this.logger.warn('No authorization header found');
      throw new UnauthorizedException('Authorization header missing');
    }

    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : authHeader;

    if (!token) {
      this.logger.warn('No token found in authorization header');
      throw new UnauthorizedException('Token missing');
    }

    try {
      // Step 1: Verify the JWT token with Supabase (source of truth for authentication)
      const {
        data: { user },
        error,
      } = await this.supabase.auth.getUser(token);

      if (error || !user) {
        this.logger.warn(`Token verification failed: ${error?.message}`);
        throw new UnauthorizedException('Invalid or expired token');
      }

      this.logger.debug(`JWT verified for user: ${user.id}`, {
        email: user.email,
        emailVerified: !!user.email_confirmed_at,
      });

      // Step 2: Ensure user profile exists in backend database (auto-sync)
      await this.ensureUserProfileExists(user);

      // Step 3: Attach user to request for use in controllers
      request.user = {
        id: user.id,
        email: user.email,
        metadata: user.user_metadata,
      };

      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      this.logger.error(`Error verifying token: ${error.message}`, error.stack);
      throw new UnauthorizedException('Token verification failed');
    }
  }

  /**
   * Ensures user profile exists in backend database
   * Auto-creates profile from Supabase Auth data if missing
   * 
   * Production-safe:
   * - Idempotent (safe to call multiple times)
   * - Uses upsert for race condition safety
   * - Only trusts JWT-verified data
   * - Comprehensive logging for audit trail
   * 
   * @param user - Supabase Auth user from JWT
   */
  private async ensureUserProfileExists(user: {
    id: string;
    email?: string;
    user_metadata?: Record<string, any>;
    email_confirmed_at?: string;
  }): Promise<void> {
    try {
      // Check if profile already exists (fast path)
      const existingProfile = await this.prisma.profile.findUnique({
        where: { id: user.id },
        select: { id: true, email: true, updatedAt: true },
      });

      if (existingProfile) {
        // Profile exists - optionally update email if changed
        if (user.email && existingProfile.email !== user.email) {
          this.logger.log(
            `Updating email for user ${user.id}: ${existingProfile.email} -> ${user.email}`,
          );
          
          await this.prisma.profile.update({
            where: { id: user.id },
            data: {
              email: user.email,
              updatedAt: new Date(),
            },
          });
          
          this.logger.log(`✅ User ${user.id} email updated successfully`);
        }
        
        return; // Profile exists, nothing more to do
      }

      // Profile doesn't exist - auto-create from JWT data
      this.logger.log(
        `🔄 Auto-creating backend profile for Supabase user: ${user.id}`,
        {
          email: user.email,
          hasMetadata: !!user.user_metadata,
          emailVerified: !!user.email_confirmed_at,
        },
      );

      // Extract full name from user metadata (common Supabase pattern)
      const fullName = user.user_metadata?.full_name || 
                      user.user_metadata?.name || 
                      user.user_metadata?.fullName ||
                      null;

      const avatarUrl = user.user_metadata?.avatar_url || 
                       user.user_metadata?.avatarUrl ||
                       null;

      // Use upsert for race condition safety
      // (handles case where another request creates profile simultaneously)
      const profile = await this.prisma.profile.upsert({
        where: { id: user.id },
        update: {
          // Update email if changed (edge case: profile created by webhook but email changed)
          email: user.email || null,
          updatedAt: new Date(),
        },
        create: {
          id: user.id,
          email: user.email || null,
          fullName: fullName,
          avatarUrl: avatarUrl,
          isPro: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });

      this.logger.log(
        `✅ Backend profile auto-created successfully for user: ${user.id}`,
        {
          email: profile.email,
          fullName: profile.fullName,
          hasAvatar: !!profile.avatarUrl,
          source: 'auto-sync-from-jwt',
        },
      );
    } catch (error) {
      this.logger.error(
        `❌ Failed to ensure user profile exists for ${user.id}: ${error.message}`,
        {
          error: error.message,
          stack: error.stack?.split('\n').slice(0, 3).join('\n'),
          userId: user.id,
          email: user.email,
        },
      );

      // Re-throw as UnauthorizedException to prevent access
      // This ensures no operations can proceed without a valid profile
      throw new UnauthorizedException(
        'Failed to sync user profile. Please try again.',
      );
    }
  }
}

