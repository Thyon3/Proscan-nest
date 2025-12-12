// common/guards/request-signature.guard.ts
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import type { Request } from 'express';

/**
 * Request Signature Guard
 * 
 * Validates HMAC-based request signatures for critical operations.
 * Prevents request tampering and replay attacks.
 * 
 * The signature is computed as:
 * HMAC-SHA256(secret, method + path + body + timestamp + userId)
 * 
 * The client must send:
 * - X-Request-Signature: HMAC signature
 * - X-Request-Timestamp: Unix timestamp (seconds)
 */
@Injectable()
export class RequestSignatureGuard implements CanActivate {
  private readonly logger = new Logger(RequestSignatureGuard.name);
  private readonly secret: string;
  private readonly maxTimestampAge = 300; // 5 minutes

  constructor(private readonly configService: ConfigService) {
    const secret = this.configService.get<string>('REQUEST_SIGNATURE_SECRET');
    
    if (!secret) {
      this.logger.warn(
        'REQUEST_SIGNATURE_SECRET not configured. Request signing will fail.',
      );
      // In development, allow if secret is missing (but log warning)
      if (process.env.NODE_ENV === 'production') {
        throw new Error('REQUEST_SIGNATURE_SECRET must be configured in production');
      }
      // Use empty string as fallback in development
      this.secret = '';
    } else {
      this.secret = secret;
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Skip validation if secret is not configured (development only)
    if ((!this.secret || this.secret === '') && process.env.NODE_ENV !== 'production') {
      this.logger.warn('Skipping signature validation (secret not configured)');
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const signature = request.headers['x-request-signature'] as string;
    const timestamp = request.headers['x-request-timestamp'] as string;

    if (!signature) {
      this.logger.warn('Missing X-Request-Signature header');
      throw new BadRequestException('Request signature is required');
    }

    if (!timestamp) {
      this.logger.warn('Missing X-Request-Timestamp header');
      throw new BadRequestException('Request timestamp is required');
    }

    // Validate timestamp to prevent replay attacks
    const timestampNum = parseInt(timestamp, 10);
    if (isNaN(timestampNum)) {
      this.logger.warn(`Invalid timestamp format: ${timestamp}`);
      throw new BadRequestException('Invalid timestamp format');
    }

    const now = Math.floor(Date.now() / 1000);
    const age = Math.abs(now - timestampNum);

    if (age > this.maxTimestampAge) {
      this.logger.warn(
        `Request timestamp too old or too far in future. Age: ${age}s, Max: ${this.maxTimestampAge}s`,
      );
      throw new UnauthorizedException('Request timestamp is invalid or expired');
    }

    // Get user ID from request (set by SupabaseAuthGuard)
    const userId = (request as any).user?.id;
    if (!userId) {
      this.logger.warn('User ID not found in request (auth guard must run first)');
      throw new UnauthorizedException('User authentication required');
    }

    // Compute expected signature
    // Extract path from URL (request.path might not include /api prefix due to global prefix)
    // The frontend sends paths with /api/ prefix, so we need to match that format
    let pathForSignature = request.path;
    
    // If path doesn't start with /api/, prepend it (global prefix is 'api')
    if (!pathForSignature.startsWith('/api/')) {
      pathForSignature = `/api${pathForSignature}`;
    }
    
    const expectedSignature = this.computeSignature(
      request.method,
      pathForSignature,
      request.body,
      timestamp,
      userId,
    );

    // Compare signatures using constant-time comparison to prevent timing attacks
    if (!this.constantTimeCompare(signature, expectedSignature)) {
      this.logger.warn(
        `Invalid request signature for user ${userId} on ${request.method} ${request.path}`,
      );
      throw new UnauthorizedException('Invalid request signature');
    }

    this.logger.debug(
      `Request signature validated for user ${userId} on ${request.method} ${request.path}`,
    );

    return true;
  }

  /**
   * Computes HMAC-SHA256 signature for the request
   */
  private computeSignature(
    method: string,
    path: string,
    body: any,
    timestamp: string,
    userId: string,
  ): string {
    // Normalize path (remove query string for signature)
    const normalizedPath = path.split('?')[0];

    // Serialize body consistently (sorted keys)
    const bodyString = body ? JSON.stringify(body, Object.keys(body).sort()) : '';

    // Create message: method + path + body + timestamp + userId
    const message = `${method.toUpperCase()}\n${normalizedPath}\n${bodyString}\n${timestamp}\n${userId}`;

    // Compute HMAC-SHA256
    const hmac = createHmac('sha256', this.secret);
    hmac.update(message);
    const signature = hmac.digest('hex');

    return signature;
  }

  /**
   * Constant-time string comparison to prevent timing attacks
   */
  private constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }
}

