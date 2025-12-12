// common/interceptors/logging.interceptor.ts
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import type { Request, Response } from 'express';

/**
 * Logging interceptor for request/response logging
 * Logs all HTTP requests and responses in structured JSON format
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const { method, url, body, query, params, headers } = request;
    const startTime = Date.now();

    // Extract user info if available
    const user = (request as any).user;
    const userId = user?.id || 'anonymous';
    const ipAddress =
      request.ip ||
      request.headers['x-forwarded-for'] ||
      request.socket.remoteAddress ||
      'unknown';

    // Log request
    this.logger.log(
      JSON.stringify({
        type: 'request',
        method,
        url,
        userId,
        ipAddress,
        userAgent: headers['user-agent'],
        timestamp: new Date().toISOString(),
        query: Object.keys(query).length > 0 ? query : undefined,
        params: Object.keys(params).length > 0 ? params : undefined,
        bodySize: body ? JSON.stringify(body).length : 0,
      }),
    );

    return next.handle().pipe(
      tap((data) => {
        const duration = Date.now() - startTime;
        const statusCode = response.statusCode;

        // Log response
        this.logger.log(
          JSON.stringify({
            type: 'response',
            method,
            url,
            statusCode,
            userId,
            duration: `${duration}ms`,
            timestamp: new Date().toISOString(),
            responseSize: data ? JSON.stringify(data).length : 0,
          }),
        );

        // Log slow requests (>1 second)
        if (duration > 1000) {
          this.logger.warn(
            JSON.stringify({
              type: 'slow_request',
              method,
              url,
              duration: `${duration}ms`,
              userId,
              timestamp: new Date().toISOString(),
            }),
          );
        }
      }),
      catchError((error) => {
        const duration = Date.now() - startTime;
        const statusCode = error.status || 500;

        // Log error response
        this.logger.error(
          JSON.stringify({
            type: 'error',
            method,
            url,
            statusCode,
            userId,
            duration: `${duration}ms`,
            error: error.message,
            stack: error.stack,
            timestamp: new Date().toISOString(),
          }),
        );

        throw error;
      }),
    );
  }
}

