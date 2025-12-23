import * as crypto from 'crypto';
import { Logger } from '@nestjs/common';

const logger = new Logger('WebhookVerification');

/**
 * Verifies Supabase webhook signature using HMAC SHA256
 * @param payload - The webhook payload
 * @param signature - The signature from the X-Supabase-Signature header
 * @param secret - The webhook secret from environment variables
 * @returns true if signature is valid, false otherwise
 */
export function verifySupabaseSignature(
  payload: string | object,
  signature: string | undefined,
  secret: string,
): boolean {
  if (!signature) {
    logger.warn('Webhook signature missing');
    return false;
  }

  if (!secret) {
    logger.error('Webhook secret not configured');
    return false;
  }

  try {
    const payloadString =
      typeof payload === 'string' ? payload : JSON.stringify(payload);
    const hmac = crypto.createHmac('sha256', secret);
    const digest = hmac.update(payloadString).digest('hex');

    // Use timing-safe comparison to prevent timing attacks
    const isValid = crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(digest),
    );

    if (!isValid) {
      logger.warn('Invalid webhook signature');
    }

    return isValid;
  } catch (error) {
    logger.error('Error verifying webhook signature', error);
    return false;
  }
}
