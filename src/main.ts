import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import * as compression from 'compression';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // Enable compression for responses > 1KB
  app.use(
    compression({
      filter: (req, res) => {
        // Only compress responses > 1KB
        if (req.headers['x-no-compression']) {
          return false;
        }
        return compression.filter(req, res);
      },
      threshold: 1024, // 1KB
      level: 6, // Compression level (0-9, 6 is a good balance)
    }),
  );

  // Enable CORS for production (configure allowed origins)
  app.enableCors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Supabase-Signature', 'X-Request-Signature', 'X-Request-Timestamp'],
  });

  // Global validation pipe for DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip properties that don't have decorators
      forbidNonWhitelisted: true, // Throw error if non-whitelisted properties are sent
      transform: true, // Automatically transform payloads to DTO instances
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

          // Global prefix for all routes
          app.setGlobalPrefix('api');

          // Swagger/OpenAPI documentation (only in non-production)
          if (process.env.NODE_ENV !== 'production') {
            try {
              const { SwaggerModule, DocumentBuilder } = await import('@nestjs/swagger');
              const config = new DocumentBuilder()
                .setTitle('ThyScan API')
                .setDescription('ThyScan Document Management API')
                .setVersion('1.0')
                .addBearerAuth(
                  {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT',
                    name: 'JWT',
                    description: 'Enter Supabase JWT token',
                    in: 'header',
                  },
                  'JWT-auth',
                )
                .addTag('documents', 'Document management operations')
                .addTag('profiles', 'User profile operations')
                .addTag('users', 'User management operations')
                .addTag('audit-logs', 'Audit log operations (admin only)')
                .build();
              const document = SwaggerModule.createDocument(app, config);
              SwaggerModule.setup('api/docs', app, document);
              logger.log('📚 Swagger documentation available at http://localhost:3000/api/docs');
            } catch (e) {
              logger.warn('Swagger not available (package not installed). Install with: npm install @nestjs/swagger swagger-ui-express');
            }
          }

          const port = process.env.PORT ?? 3000;
          await app.listen(port);

  logger.log(`🚀 Application is running on: http://localhost:${port}`);
  logger.log(`📡 Webhook endpoint: http://localhost:${port}/api/users/webhooks/supabase-user`);
}
bootstrap();
