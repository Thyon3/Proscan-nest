import { IsString, IsOptional, IsUUID, IsEmail } from 'class-validator';

/**
 * DTO for creating or updating a user profile from Supabase webhook
 */
export class CreateProfileDto {
  @IsUUID()
  id: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

