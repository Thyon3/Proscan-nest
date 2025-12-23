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
  IsIn,
} from 'class-validator';

/**
 * Valid scan modes supported by the application
 * Must match Flutter app's ScanMode enum
 *
 * Production-safe: Includes all Flutter enum values to prevent validation errors
 */
export enum ScanMode {
  DOCUMENT = 'document',
  ID_CARD = 'idCard',
  BOOK = 'book',
  EXCEL = 'excel',
  SLIDES = 'slides',
  WORD = 'word',
  TRANSLATE = 'translate',
  SCAN_CODE = 'scanCode',
  TEXT = 'text',
  // Additional modes from Flutter app
  TIMESTAMP = 'timestamp',
  EXTRACT_TEXT = 'extractText',
  QUESTION = 'question',
}

/**
 * Valid document formats
 */
export enum DocumentFormat {
  PDF = 'pdf',
  DOCX = 'docx',
}

/**
 * Valid color profiles
 */
export enum ColorProfile {
  COLOR = 'color',
  GRAYSCALE = 'grayscale',
  BLACKWHITE = 'blackwhite',
}

/**
 * DTO for creating a new document
 * Matches Flutter DocumentModel structure
 *
 * Production-ready validation:
 * - Type safety with enums
 * - Comprehensive validation rules
 * - Clear error messages
 * - Security constraints (max lengths, URL validation)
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
  @IsInt()
  @Min(100) // Minimum 100 bytes (sanity check)
  @Max(100 * 1024 * 1024) // Maximum 100 MB
  fileSize?: number; // File size in bytes for validation

  @IsOptional()
  @IsString()
  @MaxLength(500)
  filePath?: string; // Storage path: "userId/documentId.pdf"

  @IsOptional()
  @IsUrl()
  @MaxLength(2048)
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  thumbnailPath?: string; // Storage path: "userId/documentId_thumb.jpg"

  @IsEnum(DocumentFormat, {
    message: 'format must be one of: pdf, docx',
  })
  format: DocumentFormat;

  @IsInt()
  @Min(1)
  @Max(1000) // Reasonable maximum page count
  pageCount: number;

  @IsString()
  @IsEnum(ScanMode, {
    message:
      'scanMode must be one of: document, idCard, book, excel, slides, word, translate, scanCode, text, timestamp, extractText, question',
  })
  scanMode: ScanMode;

  @IsOptional()
  @IsString()
  @IsEnum(ColorProfile, {
    message: 'colorProfile must be one of: color, grayscale, blackwhite',
  })
  colorProfile?: ColorProfile;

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

  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number; // Optimistic locking version (optional for create)
}
