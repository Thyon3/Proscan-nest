import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO for searching documents
 * Supports query, filtering, sorting, and pagination
 */
export class SearchDocumentsDto {
  @IsOptional()
  @IsString()
  q?: string; // Search query (searches title, textContent, tags)

  @IsOptional()
  @IsString()
  scanMode?: string; // Filter by scan mode

  @IsOptional()
  @IsEnum(['date', 'size', 'pages', 'title'])
  sortBy?: 'date' | 'size' | 'pages' | 'title'; // Sort field

  @IsOptional()
  @IsEnum(['asc', 'desc'])
  order?: 'asc' | 'desc'; // Sort order

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page?: number; // Page number (default: 0)

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number; // Items per page (default: 20, max: 100)

  @IsOptional()
  @IsDateString()
  dateFrom?: string; // ISO date filter (optional)

  @IsOptional()
  @IsDateString()
  dateTo?: string; // ISO date filter (optional)

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPages?: number; // Minimum page count filter

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPages?: number; // Maximum page count filter
}

