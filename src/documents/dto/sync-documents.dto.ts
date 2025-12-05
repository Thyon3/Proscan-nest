import { IsOptional, IsDateString } from 'class-validator';

/**
 * DTO for syncing documents (get documents updated since timestamp)
 */
export class SyncDocumentsDto {
  @IsOptional()
  @IsDateString()
  since?: string; // ISO 8601 timestamp
}

