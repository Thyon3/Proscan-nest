import {
  IsString,
  IsOptional,
  IsUrl,
  IsInt,
  IsEnum,
  IsArray,
  IsObject,
  Min,
  Max,
  MaxLength,
  Length,
  ArrayMaxSize,
  Matches,
} from 'class-validator';

/**
 * DTO for updating an existing document
 */
export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/^https?:\/\/.+/, {
    message: 'fileUrl must be a valid HTTP/HTTPS URL',
  })
  fileUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  filePath?: string;

  @IsOptional()
  @IsUrl()
  @MaxLength(2048)
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  thumbnailPath?: string;

  @IsOptional()
  @IsEnum(['pdf', 'docx'])
  format?: 'pdf' | 'docx';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  pageCount?: number;

  @IsOptional()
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
  scanMode?: string;

  @IsOptional()
  @IsString()
  @IsEnum(['color', 'grayscale', 'blackwhite'])
  colorProfile?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000000)
  textContent?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(50)
  @MaxLength(50, { each: true })
  tags?: string[];

  @IsOptional()
  @IsObject()
  metadata?: Record<string, string>;
}

