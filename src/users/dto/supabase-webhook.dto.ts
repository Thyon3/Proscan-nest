import {
  IsString,
  IsObject,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Supabase user metadata structure
 */
class SupabaseUserMetadata {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  full_name?: string;

  @IsOptional()
  @IsString()
  avatar_url?: string;

  @IsOptional()
  @IsString()
  picture?: string;
}

/**
 * Supabase user record structure from webhook
 */
class SupabaseUserRecord {
  @IsString()
  id: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupabaseUserMetadata)
  user_metadata?: SupabaseUserMetadata;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupabaseUserMetadata)
  raw_user_meta_data?: SupabaseUserMetadata;
}

/**
 * DTO for Supabase webhook payload
 */
export class SupabaseWebhookDto {
  @IsString()
  type: string; // 'INSERT', 'UPDATE', 'DELETE'

  @IsOptional()
  @ValidateNested()
  @Type(() => SupabaseUserRecord)
  record?: SupabaseUserRecord;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupabaseUserRecord)
  old_record?: SupabaseUserRecord;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupabaseUserRecord)
  new_record?: SupabaseUserRecord;
}
