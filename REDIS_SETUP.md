# Redis Setup Guide for ThyScan Backend

## What is Redis?

Redis is an in-memory data store that acts as a message broker for Bull job queues. It's required for:
- Storage cleanup job queue
- Document retention cleanup job queue
- Background job processing with retries

## Installation Options

### Option 1: Docker (Recommended - Easiest)

If you have Docker installed:

```bash
# Run Redis in a Docker container
docker run -d --name redis -p 6379:6379 redis:7-alpine

# To stop Redis
docker stop redis

# To start Redis again
docker start redis

# To remove the container
docker rm redis
```

### Option 2: Windows Native Installation

1. **Download Redis for Windows:**
   - Visit: https://github.com/microsoftarchive/redis/releases
   - Download the latest `.msi` installer
   - Or use WSL2 (Windows Subsystem for Linux) and install Redis there

2. **Using WSL2 (Recommended for Windows):**
   ```bash
   # In WSL2 terminal
   sudo apt update
   sudo apt install redis-server
   
   # Start Redis
   sudo service redis-server start
   
   # Check if Redis is running
   redis-cli ping
   # Should return: PONG
   ```

3. **Using Memurai (Windows-native Redis alternative):**
   - Download from: https://www.memurai.com/
   - Install and start the service
   - It's compatible with Redis

### Option 3: Cloud Redis (Production)

For production, use managed Redis services:
- **Redis Cloud**: https://redis.com/cloud/
- **AWS ElastiCache**: https://aws.amazon.com/elasticache/
- **Azure Cache for Redis**: https://azure.microsoft.com/services/cache/
- **DigitalOcean Managed Redis**: https://www.digitalocean.com/products/managed-redis

## Configuration

### Environment Variables

Add to your `.env` file:

```env
# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=  # Leave empty for local development, set for production

# For Docker (if Redis is in a container)
# REDIS_HOST=host.docker.internal  # On Windows/Mac
# REDIS_HOST=172.17.0.1           # On Linux

# For Cloud Redis (example)
# REDIS_HOST=your-redis-instance.redis.cloud
# REDIS_PORT=12345
# REDIS_PASSWORD=your-secure-password
```

### Verify Redis Connection

Test if Redis is accessible:

```bash
# Using redis-cli (if installed)
redis-cli ping
# Should return: PONG

# Or test from Node.js
node -e "const redis = require('redis'); const client = redis.createClient({host: 'localhost', port: 6379}); client.ping().then(r => console.log(r)).then(() => client.quit());"
```

## Development Alternative: In-Memory Queue

If you don't want to install Redis for development, you can use an in-memory queue adapter. However, **this is NOT recommended for production** as jobs will be lost on server restart.

### Install in-memory adapter:

```bash
npm install --save-dev bullmq
```

### Modify `storage.module.ts` (Development Only):

```typescript
// Only for development - NOT for production!
import { BullModule } from '@nestjs/bull';
import { Queue } from 'bullmq';

@Module({
  imports: [
    BullModule.registerQueueAsync({
      name: 'storage-cleanup',
      useFactory: () => {
        // In-memory queue for development (no Redis needed)
        if (process.env.NODE_ENV === 'development' && !process.env.REDIS_HOST) {
          return {
            // Use in-memory adapter
            // Note: This requires modifying Bull configuration
          };
        }
        // Production: Use Redis
        return {
          redis: {
            host: process.env.REDIS_HOST || 'localhost',
            port: parseInt(process.env.REDIS_PORT || '6379'),
            password: process.env.REDIS_PASSWORD,
          },
        };
      },
    }),
  ],
})
```

**⚠️ Warning:** In-memory queues are not persistent and jobs will be lost on restart. Use Redis for production.

## Starting Redis

### Docker:
```bash
docker start redis
```

### WSL2:
```bash
sudo service redis-server start
```

### Windows Service (if installed as service):
Redis will start automatically with Windows.

### Manual Start (if installed manually):
```bash
redis-server
```

## Checking Redis Status

```bash
# Check if Redis is running
redis-cli ping
# Returns: PONG if running

# Check Redis info
redis-cli info

# Monitor Redis commands
redis-cli monitor
```

## Troubleshooting

### Redis Connection Failed

1. **Check if Redis is running:**
   ```bash
   redis-cli ping
   ```

2. **Check port 6379 is not blocked:**
   ```bash
   netstat -an | findstr 6379  # Windows
   netstat -an | grep 6379     # Linux/Mac
   ```

3. **Check firewall settings** - Port 6379 should be open

4. **Verify environment variables** in `.env` file

### Connection Refused

- Redis might not be running
- Wrong host/port in configuration
- Firewall blocking the connection

### For Development Without Redis

If you absolutely cannot use Redis for development, you can temporarily disable the job queues:

1. Comment out the queue registration in `storage.module.ts`
2. Modify `documents.service.ts` to skip queue operations if Redis is unavailable
3. **Remember:** This means failed storage deletions won't be retried

## Production Recommendations

1. **Use managed Redis service** (Redis Cloud, AWS ElastiCache, etc.)
2. **Enable Redis persistence** (RDB or AOF)
3. **Set up Redis password** authentication
4. **Monitor Redis memory usage**
5. **Set up Redis replication** for high availability
6. **Configure Redis eviction policies** if memory is limited

## Quick Start (Docker - Recommended)

```bash
# 1. Start Redis
docker run -d --name redis -p 6379:6379 redis:7-alpine

# 2. Verify it's running
docker ps | grep redis

# 3. Test connection
docker exec -it redis redis-cli ping

# 4. Start your NestJS app
npm run start:dev
```

That's it! Your Bull queues will now work.

