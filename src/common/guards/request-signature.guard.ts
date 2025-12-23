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
 * Extend Express Request to include authenticated user
 * (set by SupabaseAuthGuard)
 */
interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
  };
}

/**
 * Request Signature Guard
 *
 * Validates HMAC-based request signatures for critical operations.
 */
@Injectable()
export class RequestSignatureGuard implements CanActivate {
  private readonly logger = new Logger(RequestSignatureGuard.name);
  private readonly secret: string;
  private readonly maxTimestampAge = 300; // 5 minutes

  constructor(private readonly configService: ConfigService) {
    const secret = this.configService.get<string>('REQUEST_SIGNATURE_SECRET');

    this.logger.log(
      // eslint-disable-next-line prettier/prettier
      `🔐 [RequestSignature] Secret loaded: ${secret ? `YES (${secret.length} chars)` : 'NO'
      }`,
    );

    if (!secret) {
      this.logger.warn(
        'REQUEST_SIGNATURE_SECRET not configured. Request signing will fail.',
      );

      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          'REQUEST_SIGNATURE_SECRET must be configured in production',
        );
      }

      this.secret = '';
    } else {
      this.secret = secret;
    }
  }

  canActivate(context: ExecutionContext): boolean {
    // Skip validation in development if secret is missing
    if (!this.secret && process.env.NODE_ENV !== 'production') {
      this.logger.warn('Skipping signature validation (secret not configured)');
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const signature = request.headers['x-request-signature'];
    const timestamp = request.headers['x-request-timestamp'];

    if (typeof signature !== 'string') {
      throw new BadRequestException('Request signature is required');
    }

    if (typeof timestamp !== 'string') {
      throw new BadRequestException('Request timestamp is required');
    }

    const timestampNum = Number(timestamp);
    if (Number.isNaN(timestampNum)) {
      throw new BadRequestException('Invalid timestamp format');
    }

    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - timestampNum) > this.maxTimestampAge) {
      throw new UnauthorizedException(
        'Request timestamp is invalid or expired',
      );
    }

    const userId = request.user?.id;
    if (!userId) {
      throw new UnauthorizedException('User authentication required');
    }

    let pathForSignature = request.path;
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

    if (!this.constantTimeCompare(signature, expectedSignature)) {
      throw new UnauthorizedException('Invalid request signature');
    }

    return true;
  }

  private computeSignature(
    method: string,
    path: string,
    body: unknown,
    timestamp: string,
    userId: string,
  ): string {
    const normalizedPath = path.split('?')[0];

    const bodyString =
      body && typeof body === 'object'
        ? JSON.stringify(body, Object.keys(body).sort())
        : '';

    const message = `${method.toUpperCase()}\n${normalizedPath}\n${bodyString}\n${timestamp}\n${userId}`;

    return createHmac('sha256', this.secret).update(message).digest('hex');
  }

  private constantTimeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) return false;

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }
}
