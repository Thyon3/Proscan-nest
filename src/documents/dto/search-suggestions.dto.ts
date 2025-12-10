import {
  IsString,
  IsOptional,
  IsInt,
  MinLength,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO for search suggestions/autocomplete
 */
export class SearchSuggestionsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q: string; // Search query (minimum 1 character)

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50) // Maximum 50 suggestions
  limit?: number; // Maximum number of suggestions (default: 10)
}

