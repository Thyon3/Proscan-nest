import {
  IsString,
  IsOptional,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * DTO for updating user profile.
 *
 * Used in PATCH /profiles/me endpoint.
 * All fields are optional - only provided fields will be updated.
 */
export class UpdateProfileDto {
  /**
   * User's full name.
   * Must be between 1 and 255 characters.
   */
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Full name must be at least 1 character' })
  @MaxLength(255, { message: 'Full name must not exceed 255 characters' })
  fullName?: string;

  /**
   * URL to user's avatar image (Supabase Storage URL).
   * Must be a valid URL format.
   */
  @IsOptional()
  @IsUrl({}, { message: 'Avatar URL must be a valid URL' })
  avatarUrl?: string;
}

