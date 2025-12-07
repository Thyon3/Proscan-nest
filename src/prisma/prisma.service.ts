import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Prisma Service - Manages database connection lifecycle
 *
 * This service extends PrismaClient and provides:
 * - Automatic connection on module initialization
 * - Graceful disconnection on module destruction
 * - Database connection URL configuration via ConfigService
 * - Production-ready error handling and logging
 *
 * **Usage:**
 * ```typescript
 * constructor(private readonly prisma: PrismaService) {}
 *
 * async getUsers() {
 *   return this.prisma.profile.findMany();
 * }
 * ```
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private pool: Pool | null = null;

  constructor(private readonly configService: ConfigService) {
    // Retrieve DATABASE_URL from ConfigService
    const databaseUrl = configService.get<string>('DATABASE_URL');

    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL is not configured in environment variables. ' +
          'Please ensure DATABASE_URL is set in your .env file.',
      );
    }

    // Prisma 7: Create PostgreSQL adapter with connection pool
    // Prisma 7 requires either 'adapter' or 'accelerateUrl' in constructor
    // Create pool as local variable (can't use 'this' before super())
    const pool = new Pool({ connectionString: databaseUrl });
    const adapter = new PrismaPg(pool);

    // Initialize PrismaClient with adapter and logging configuration
    super({
      adapter,
      log:
        process.env.NODE_ENV === 'development'
          ? [
              { emit: 'event', level: 'query' },
              { emit: 'event', level: 'error' },
              { emit: 'event', level: 'info' },
              { emit: 'event', level: 'warn' },
            ]
          : [
              { emit: 'event', level: 'error' },
              { emit: 'event', level: 'warn' },
            ],
      errorFormat:
        process.env.NODE_ENV === 'development' ? 'pretty' : 'minimal',
    });

    // Store pool reference after super() call
    this.pool = pool;

    // Set up event listeners for logging
    this.setupEventListeners();
  }

  /**
   * Sets up Prisma event listeners for query logging and error handling.
   * Only enabled in development mode for performance.
   */
  private setupEventListeners(): void {
    // Log database queries in development mode
    if (process.env.NODE_ENV !== 'production') {
      this.$on('query' as never, (e: any) => {
        this.logger.debug(`Query: ${e.query}`);
        this.logger.debug(`Params: ${e.params}`);
        this.logger.debug(`Duration: ${e.duration}ms`);
      });
    }

    // Log all Prisma errors
    this.$on('error' as never, (e: any) => {
      this.logger.error('Prisma error:', e);
    });
  }

  /**
   * Lifecycle hook: Called when the module is initialized.
   * Establishes the database connection.
   *
   * @throws Error if connection fails
   */
  async onModuleInit(): Promise<void> {
    try {
      this.logger.log('Connecting to database...');
      await this.$connect();
      this.logger.log('Database connected successfully');
    } catch (error) {
      this.logger.error(
        'Failed to connect to database',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  /**
   * Lifecycle hook: Called when the module is destroyed.
   * Gracefully disconnects from the database and closes the connection pool.
   */
  async onModuleDestroy(): Promise<void> {
    try {
      this.logger.log('Disconnecting from database...');
      await this.$disconnect();
      
      // Close the PostgreSQL connection pool
      if (this.pool) {
        await this.pool.end();
        this.pool = null;
        this.logger.log('Connection pool closed');
      }
      
      this.logger.log('Database disconnected successfully');
    } catch (error) {
      this.logger.error(
        'Error disconnecting from database',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Health check method to verify database connection
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error('Database health check failed', error);
      return false;
    }
  }
}

