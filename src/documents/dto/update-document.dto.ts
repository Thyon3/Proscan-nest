import {
  IsString,
  IsOptional,
  IsUrl,
  IsInt,
  IsEnum,
  IsArray,
  IsObject,
  Min,
  MaxLength,
} from 'class-validator';

/**
 * DTO for updating an existing document
 */
export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(2048) // Reasonable limit for URLs
  fileUrl?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(2048) // Reasonable limit for URLs
  thumbnailUrl?: string;

  @IsOptional()
  @IsEnum(['pdf', 'docx'])
  format?: 'pdf' | 'docx';

  @IsOptional()
  @IsInt()
  @Min(1)
  pageCount?: number;

  @IsOptional()
  @IsString()
  scanMode?: string;

  @IsOptional()
  @IsString()
  colorProfile?: string;

  @IsOptional()
  @IsString()
  textContent?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsObject()
  metadata?: Record<string, string>;
}

