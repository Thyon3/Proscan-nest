import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from './prisma.service';

/**
 * Prisma Module - Global module that provides PrismaService
 * to all modules in the application.
 *
 * **Features:**
 * - **Global Module**: Available throughout the application without explicit imports
 * - **ConfigModule Integration**: Provides ConfigService for database URL configuration
 * - **Automatic Lifecycle Management**: Handles connection/disconnection automatically
 *
 * **Usage:**
 * Since this module is global, you can inject PrismaService directly into any service:
 * ```typescript
 * @Injectable()
 * export class YourService {
 *   constructor(private readonly prisma: PrismaService) {}
 * }
 * ```
 */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}

