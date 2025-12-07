import {
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ProfilesService } from './profiles.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Profile } from './entities/profile.entity';

/**
 * Profiles Controller - Handles profile HTTP requests.
 *
 * All endpoints require Supabase JWT authentication.
 * User ID is extracted from the JWT token automatically.
 */
@Controller('profiles')
@UseGuards(SupabaseAuthGuard)
export class ProfilesController {
  private readonly logger = new Logger(ProfilesController.name);

  constructor(private readonly profilesService: ProfilesService) {}

  /**
   * Gets the current authenticated user's profile.
   *
   * GET /api/profiles/me
   *
   * **Authentication:**
   * - Requires valid Supabase JWT token
   * - User ID is extracted from token automatically
   *
   * **Returns:**
   * - User's profile data
   *
   * **Errors:**
   * - 401: Unauthorized (invalid/missing token)
   * - 404: Profile not found
   */
  @Get('me')
  async getCurrentProfile(
    @CurrentUser() user: { id: string },
  ): Promise<Profile> {
    this.logger.log(`Getting profile for user: ${user.id}`);
    return this.profilesService.getCurrentProfile(user.id);
  }

  /**
   * Updates the current authenticated user's profile.
   *
   * PATCH /api/profiles/me
   *
   * **Authentication:**
   * - Requires valid Supabase JWT token
   * - User ID is extracted from token automatically
   *
   * **Request Body:**
   * ```json
   * {
   *   "fullName": "John Doe",  // Optional
   *   "avatarUrl": "https://..." // Optional
   * }
   * ```
   *
   * **Returns:**
   * - Updated profile data
   *
   * **Errors:**
   * - 401: Unauthorized (invalid/missing token)
   * - 400: Bad Request (validation failed)
   * - 404: Profile not found
   */
  @Patch('me')
  @HttpCode(HttpStatus.OK)
  async updateProfile(
    @CurrentUser() user: { id: string },
    @Body() updateDto: UpdateProfileDto,
  ): Promise<Profile> {
    this.logger.log(`Updating profile for user: ${user.id}`, {
      fields: Object.keys(updateDto),
    });
    return this.profilesService.updateProfile(user.id, updateDto);
  }
}

