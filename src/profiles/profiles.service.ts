import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { InputSanitizer } from '../common/utils/input-sanitizer.util';
import { Profile } from './entities/profile.entity';

/**
 * Profiles Service - Handles profile business logic.
 *
 * Manages user profile operations including:
 * - Fetching current user's profile
 * - Updating profile information (full name, avatar URL)
 * - Profile validation and error handling
 */
@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Gets the current user's profile.
   *
   * @param userId - User's UUID from JWT token
   * @returns User's profile
   * @throws NotFoundException if profile doesn't exist
   */
  async getCurrentProfile(userId: string): Promise<Profile> {
    try {
      this.logger.log(`Fetching profile for user: ${userId}`);

      const profile = await this.prisma.profile.findUnique({
        where: { id: userId },
      });

      if (!profile) {
        this.logger.warn(`Profile not found for user: ${userId}`);
        throw new NotFoundException(`Profile not found for user: ${userId}`);
      }

      this.logger.log(`Profile found for user: ${userId}`);
      return profile as Profile;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to get profile for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Updates the current user's profile.
   *
   * Only updates fields that are provided in the DTO.
   * Validates input and ensures profile exists before updating.
   *
   * @param userId - User's UUID from JWT token
   * @param updateDto - Profile update data
   * @returns Updated profile
   * @throws NotFoundException if profile doesn't exist
   * @throws BadRequestException if validation fails
   */
  async updateProfile(
    userId: string,
    updateDto: UpdateProfileDto,
  ): Promise<Profile> {
    try {
      this.logger.log(`Updating profile for user: ${userId}`, {
        fields: Object.keys(updateDto),
      });

      // Check if profile exists
      const existingProfile = await this.prisma.profile.findUnique({
        where: { id: userId },
      });

      if (!existingProfile) {
        this.logger.warn(`Profile not found for user: ${userId}`);
        throw new NotFoundException(`Profile not found for user: ${userId}`);
      }

      // Validate update data
      if (Object.keys(updateDto).length === 0) {
        throw new BadRequestException(
          'At least one field must be provided for update',
        );
      }

      // Prepare update data (only include provided fields)
      const updateData: {
        fullName?: string | null;
        avatarUrl?: string | null;
        updatedAt: Date;
      } = {
        updatedAt: new Date(),
      };

      // Sanitize inputs before database operations

      if (updateDto.fullName !== undefined) {
        // Allow null to clear full name
        updateData.fullName = updateDto.fullName
          ? InputSanitizer.sanitizeString(updateDto.fullName)
          : null;
      }

      if (updateDto.avatarUrl !== undefined) {
        // Allow null to clear avatar
        updateData.avatarUrl = updateDto.avatarUrl || null;
      }

      // Update profile
      const updatedProfile = await this.prisma.profile.update({
        where: { id: userId },
        data: updateData,
      });

      this.logger.log(`Profile updated successfully for user: ${userId}`);
      return updatedProfile as Profile;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      this.logger.error(
        `Failed to update profile for user ${userId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
