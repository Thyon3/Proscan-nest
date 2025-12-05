# Prisma 7 Setup Guide

## Changes Required for Prisma 7

Prisma 7 has changed how database connection URLs are configured. The `url` property is no longer allowed in `schema.prisma` and must be passed to the PrismaClient constructor instead.

## Fixed Files

### 1. `prisma/schema.prisma`
- ✅ Removed `url = env("DATABASE_URL")` from datasource
- Connection URL is now configured in `PrismaService` constructor

### 2. `src/prisma/prisma.service.ts`
- ✅ Updated to inject `ConfigService`
- ✅ Passes `DATABASE_URL` to PrismaClient via `datasources` option

### 3. `src/prisma/prisma.module.ts`
- ✅ Added `ConfigModule` import to provide `ConfigService`

## Steps to Run

### Step 1: Generate Prisma Client

First, generate the Prisma client with the updated schema:

```bash
cd ThyscanBackend/thyscan-backend
npx prisma generate
```

This will:
- Read the schema from `prisma/schema.prisma`
- Generate TypeScript types
- Create the Prisma client with proper types

### Step 2: Run Migration

After generating the client, run the migration:

```bash
npx prisma migrate dev --name add_document_fields
```

This will:
- Create the migration files
- Apply the migration to your database
- Update the Prisma client

### Step 3: Verify Environment Variables

Make sure your `.env` file has:

```env
DATABASE_URL="postgresql://user:password@localhost:5432/thyscan?schema=public"
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_ANON_KEY="your-anon-key"
PORT=3000
NODE_ENV=development
ALLOWED_ORIGINS="*"
```

### Step 4: Start the Server

```bash
npm run start:dev
```

## Troubleshooting

### Error: "Property 'profile' does not exist on type 'PrismaService'"

**Solution:** Run `npx prisma generate` to regenerate the Prisma client with the updated schema.

### Error: "Cannot find module '@prisma/client'"

**Solution:** 
```bash
npm install
npx prisma generate
```

### Error: "DATABASE_URL is not defined"

**Solution:** 
1. Check that `.env` file exists in the backend root
2. Verify `DATABASE_URL` is set correctly
3. Make sure `ConfigModule` is imported in `AppModule`

### Migration Fails

If migration fails, you can reset the database (⚠️ **WARNING: This deletes all data**):

```bash
npx prisma migrate reset
```

Then run the migration again:

```bash
npx prisma migrate dev --name add_document_fields
```

## What Changed in Prisma 7

### Before (Prisma 6)
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

```typescript
constructor() {
  super();
}
```

### After (Prisma 7)
```prisma
datasource db {
  provider = "postgresql"
  // url removed - configured in code
}
```

```typescript
constructor(private readonly configService: ConfigService) {
  super({
    datasources: {
      db: {
        url: configService.get<string>('DATABASE_URL'),
      },
    },
  });
}
```

## Verification

After setup, verify everything works:

1. **Check Prisma Client Generation:**
   ```bash
   npx prisma generate
   # Should complete without errors
   ```

2. **Check Database Connection:**
   ```bash
   npm run start:dev
   # Should see: "Database connected successfully"
   ```

3. **Check Types:**
   - Open `src/users/users.service.ts`
   - `this.prisma.profile` should have autocomplete
   - No TypeScript errors

## Next Steps

Once the server starts successfully:

1. Test the API endpoints
2. Verify document upload works
3. Check database tables are created correctly

See `DOCUMENT_UPLOAD_SETUP.md` for complete setup instructions.

