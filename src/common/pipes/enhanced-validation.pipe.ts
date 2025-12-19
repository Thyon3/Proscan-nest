import {
  ValidationPipe,
  BadRequestException,
  ValidationError,
} from '@nestjs/common';

/**
 * Enhanced Validation Pipe with actionable error messages
 * 
 * Production-ready features:
 * - Clear, descriptive error messages
 * - Field-specific validation feedback
 * - No sensitive data exposure
 * - Client-friendly error format
 */
export class EnhancedValidationPipe extends ValidationPipe {
  constructor() {
    super({
      whitelist: true, // Strip non-whitelisted properties
      forbidNonWhitelisted: false, // Don't reject extra properties (for flexibility)
      transform: true, // Transform payloads to DTO instances
      transformOptions: {
        enableImplicitConversion: true, // Auto-convert types
      },
      exceptionFactory: (errors: ValidationError[]) => {
        // Format validation errors for better client experience
        const formattedErrors = this.formatErrors(errors);
        
        return new BadRequestException({
          statusCode: 400,
          message: 'Validation failed',
          errors: formattedErrors,
          timestamp: new Date().toISOString(),
        });
      },
    });
  }

  /**
   * Format validation errors into actionable messages
   */
  private formatErrors(errors: ValidationError[]): Record<string, string[]> {
    const formattedErrors: Record<string, string[]> = {};

    for (const error of errors) {
      const field = error.property;
      const constraints = error.constraints || {};
      
      // Convert constraint object to array of messages
      const messages = Object.values(constraints).map((message) => {
        // Enhance common validation messages
        return this.enhanceMessage(field, message);
      });

      formattedErrors[field] = messages;
    }

    return formattedErrors;
  }

  /**
   * Enhance validation messages with actionable guidance
   */
  private enhanceMessage(field: string, message: string): string {
    // Add helpful hints for common validation errors
    if (message.includes('must be one of')) {
      return `${message}. Please check that your client is sending a valid value for ${field}.`;
    }

    if (message.includes('must be a UUID')) {
      return `${message}. The ${field} should be a valid UUID v4 format (e.g., "550e8400-e29b-41d4-a716-446655440000").`;
    }

    if (message.includes('must be a URL')) {
      return `${message}. The ${field} should be a valid HTTP/HTTPS URL.`;
    }

    if (message.includes('should not be empty')) {
      return `${message}. The ${field} is required and cannot be empty.`;
    }

    // Return original message if no enhancement needed
    return message;
  }
}
