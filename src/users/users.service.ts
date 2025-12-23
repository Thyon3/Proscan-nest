import {
  Injectable,
  Logger,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProfileDto } from './dto/create-profile.dto';

/**
 * Users Service - Handles user profile operations
 * Manages synchronization between Supabase auth and PostgreSQL profiles table
 */
@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates or updates a user profile from Supabase authentication data
   * Uses upsert to handle both new users and profile updates
   *
   * @param data - Profile data from Supabase webhook
   * @returns Created or updated profile
   */
  async createOrUpdateProfile(data: CreateProfileDto) {
    const { id, email, fullName, avatarUrl } = data;

    try {
      this.logger.log(`Creating/updating profile for user: ${id}`);

      // Validate email uniqueness if provided
      if (email) {
        const existingProfile = await this.prisma.profile.findUnique({
          where: { email },
        });

        // If email exists but belongs to a different user, it's a conflict
        if (existingProfile && existingProfile.id !== id) {
          this.logger.warn(
            `Email ${email} already exists for user ${existingProfile.id}`,
          );
          throw new ConflictException(`Email ${email} is already registered`);
        }
      }

      // Convert undefined to null for Prisma (database expects null, not undefined)
      const emailValue = email ?? null;
      const fullNameValue = fullName ?? null;
      const avatarUrlValue = avatarUrl ?? null;

      // Upsert profile - creates if doesn't exist, updates if it does
      const profile = await this.prisma.profile.upsert({
        where: { id },
        update: {
          email: emailValue,
          fullName: fullNameValue,
          avatarUrl: avatarUrlValue,
          updatedAt: new Date(),
        },
        create: {
          id,
          email: emailValue,
          fullName: fullNameValue,
          avatarUrl: avatarUrlValue,
        },
      });

      this.logger.log(`Profile ${profile.id} successfully created/updated`);
      return profile;
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }

      this.logger.error(
        `Failed to create/update profile for user ${id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Retrieves a user profile by ID
   *
   * @param id - User UUID
   * @returns User profile or null if not found
   */
  async getProfileById(id: string) {
    try {
      const profile = await this.prisma.profile.findUnique({
        where: { id },
        include: {
          documents: {
            select: {
              id: true,
              title: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: 'desc',
            },
            take: 10, // Limit to recent documents
          },
        },
      });

      if (!profile) {
        this.logger.warn(`Profile not found for user: ${id}`);
        throw new NotFoundException(`Profile with ID ${id} not found`);
      }

      return profile;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to get profile for user ${id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Retrieves a user profile by email
   *
   * @param email - User email
   * @returns User profile or null if not found
   */
  async getProfileByEmail(email: string) {
    try {
      const profile = await this.prisma.profile.findUnique({
        where: { email },
      });

      if (!profile) {
        this.logger.warn(`Profile not found for email: ${email}`);
        throw new NotFoundException(`Profile with email ${email} not found`);
      }

      return profile;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Failed to get profile for email ${email}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Updates user profile (for manual updates via API)
   *
   * @param id - User UUID
   * @param data - Profile update data
   * @returns Updated profile
   */
  async updateProfile(id: string, data: Partial<CreateProfileDto>) {
    try {
      this.logger.log(`Updating profile for user: ${id}`);

      // Check if profile exists
      const existingProfile = await this.getProfileById(id);

      const profile = await this.prisma.profile.update({
        where: { id },
        data: {
          email: data.email ?? existingProfile.email,
          fullName: data.fullName ?? existingProfile.fullName,
          avatarUrl: data.avatarUrl ?? existingProfile.avatarUrl,
          updatedAt: new Date(),
        },
      });

      this.logger.log(`Profile ${profile.id} successfully updated`);
      return profile;
    } catch (error) {
      this.logger.error(
        `Failed to update profile for user ${id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
