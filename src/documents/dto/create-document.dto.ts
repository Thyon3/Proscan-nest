import {
  IsString,
  IsUUID,
  IsInt,
  IsOptional,
  IsUrl,
  IsEnum,
  IsArray,
  IsObject,
  Min,
  MaxLength,
} from 'class-validator';

/**
 * DTO for creating a new document
 * Matches Flutter DocumentModel structure
 */
export class CreateDocumentDto {
  @IsUUID()
  id: string;

  @IsString()
  @MaxLength(255)
  title: string;

  @IsString()
  fileUrl: string; // Supabase Storage URL (using @IsString instead of @IsUrl for more lenient validation)

  @IsOptional()
  @IsUrl()
  @MaxLength(2048) // Reasonable limit for URLs
  thumbnailUrl?: string;

  @IsEnum(['pdf', 'docx'])
  format: 'pdf' | 'docx';

  @IsInt()
  @Min(1)
  pageCount: number;

  @IsString()
  scanMode: string; // 'document', 'idCard', 'book', 'excel', 'slides', 'word', 'translate', 'scanCode'

  @IsOptional()
  @IsString()
  colorProfile?: string; // 'color', 'grayscale', 'blackwhite'

  @IsOptional()
  @IsString()
  textContent?: string; // For text/docx documents

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsObject()
  metadata?: Record<string, string>;
}

