import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BulkDeleteDocumentsDto {
  @ApiProperty({
    description: 'Array of document UUIDs to delete',
    example: [
      '550e8400-e29b-41d4-a716-446655440000',
      '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    ],
    minItems: 1,
    maxItems: 100,
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one document ID is required' })
  @ArrayMaxSize(100, { message: 'Maximum 100 documents can be deleted at once' })
  @IsUUID('4', { each: true, message: 'Each document ID must be a valid UUID' })
  @IsNotEmpty({ message: 'Document IDs array cannot be empty' })
  documentIds: string[];

  @ApiProperty({
    description:
      'If true, permanently deletes documents. If false, soft deletes (default: true)',
    example: true,
    required: false,
    default: true,
  })
  @IsOptional()
  @IsBoolean({ message: 'hardDelete must be a boolean value' })
  hardDelete?: boolean = true;
}
