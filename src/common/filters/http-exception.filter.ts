// common/filters/http-exception.filter.ts
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Global exception filter for handling HTTP exceptions
 * Provides structured error responses and logging
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    const errorResponse = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message:
        typeof message === 'string'
          ? message
          : (message as any).message || 'An error occurred',
      ...(typeof message === 'object' && (message as any).error
        ? { error: (message as any).error }
        : {}),
    };

    // Log error
    this.logger.error(
      JSON.stringify({
        type: 'http_exception',
        statusCode: status,
        method: request.method,
        url: request.url,
        message: errorResponse.message,
        userId: (request as any).user?.id || 'anonymous',
        ipAddress:
          request.ip ||
          request.headers['x-forwarded-for'] ||
          request.socket.remoteAddress ||
          'unknown',
        timestamp: errorResponse.timestamp,
        stack: exception instanceof Error ? exception.stack : undefined,
      }),
    );

    response.status(status).json(errorResponse);
  }
}

