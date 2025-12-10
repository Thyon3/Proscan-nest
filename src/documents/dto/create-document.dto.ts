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
  Max,
  MaxLength,
  Length,
  ArrayMaxSize,
  ValidateIf,
  Matches,
} from 'class-validator';

/**
 * DTO for creating a new document
 * Matches Flutter DocumentModel structure
 */
export class CreateDocumentDto {
  @IsUUID()
  id: string;

  @IsString()
  @Length(1, 255)
  title: string;

  @IsString()
  @MaxLength(2048)
  @Matches(/^https?:\/\/.+/, {
    message: 'fileUrl must be a valid HTTP/HTTPS URL',
  })
  fileUrl: string; // Supabase Storage URL

  @IsOptional()
  @IsUrl()
  @MaxLength(2048)
  thumbnailUrl?: string;

  @IsEnum(['pdf', 'docx'])
  format: 'pdf' | 'docx';

  @IsInt()
  @Min(1)
  @Max(1000) // Reasonable maximum page count
  pageCount: number;

  @IsString()
  @IsEnum([
    'document',
    'idCard',
    'book',
    'excel',
    'slides',
    'word',
    'translate',
    'scanCode',
    'text',
  ])
  scanMode: string;

  @IsOptional()
  @IsString()
  @IsEnum(['color', 'grayscale', 'blackwhite'])
  colorProfile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000000) // 1MB text content limit
  textContent?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(50) // Maximum 50 tags
  @MaxLength(50, { each: true }) // Each tag max 50 chars
  tags?: string[];

  @IsOptional()
  @IsObject()
  metadata?: Record<string, string>;
}

