// src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';
import { EnhancedValidationPipe } from './common/pipes/enhanced-validation.pipe';
const compression = require('compression');

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
  });

  app.setGlobalPrefix('api');

  // compression middleware
  app.use(compression());

  // Global validation pipe with enhanced error messages
  app.useGlobalPipes(new EnhancedValidationPipe());

  // IMPORTANT: Do NOT instantiate ThrottlerGuard here via useGlobalGuards(new ThrottlerGuard())
  // The Throttler guard is already provided globally via APP_GUARD in AppModule.
  // If you also call useGlobalGuards(new ThrottlerGuard()), you'll register it twice and crash.

  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}`);
}

bootstrap().catch((err) => {
  // If bootstrap fails, print the stack
  // (this helps surface underlying config/connection errors)
  // eslint-disable-next-line no-console
  console.error('Bootstrap error:', err);
  process.exit(1);
});
