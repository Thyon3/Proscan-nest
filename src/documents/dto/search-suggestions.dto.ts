import { IsString, IsOptional, MinLength, MaxLength } from 'class-validator';

/**
 * DTO for search suggestions/autocomplete
 */
export class SearchSuggestionsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q: string; // Search query (minimum 1 character)

  @IsOptional()
  @MinLength(1)
  @MaxLength(10)
  limit?: number; // Maximum number of suggestions (default: 10)
}

