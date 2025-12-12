# Steps to Apply Prisma Migration to Supabase

## Prerequisites
- All tables in Supabase have been deleted (as you requested)
- You have access to Supabase SQL Editor
- DATABASE_URL is configured in your `.env` file

## Step 1: Delete All Existing Tables (if not already done)

Run this in Supabase SQL Editor:

```sql
DROP TABLE IF EXISTS "document_audit_logs" CASCADE;
DROP TABLE IF EXISTS "documents" CASCADE;
DROP TABLE IF EXISTS "profiles" CASCADE;
DROP FUNCTION IF EXISTS documents_search_vector_update() CASCADE;
```

## Step 2: Apply the Migration

### Option A: Using Prisma Migrate (Recommended)

```bash
cd ThyscanBackend/thyscan-backend
npx prisma migrate deploy
```

This will:
- Apply the migration from `prisma/migrations/20250111000000_init/migration.sql`
- Mark it as applied in the `_prisma_migrations` table
- Ensure database matches schema exactly

### Option B: Manual SQL Execution

1. Open Supabase Dashboard → SQL Editor
2. Copy the entire contents of `prisma/migrations/20250111000000_init/migration.sql`
3. Paste and execute

## Step 3: Verify Migration

```bash
# Regenerate Prisma Client (already done, but verify)
npx prisma generate

# Pull schema from database to verify it matches
npx prisma db pull --force
```

Compare the pulled schema with `prisma/schema.prisma` - they should match.

## Step 4: Test Prisma Queries

Run your backend and test:
- Creating a document
- Finding documents by userId
- Soft deleting a document
- Searching documents
- Creating audit logs

## What the Migration Creates

### Tables
1. **profiles** - User profiles
2. **documents** - Document metadata
3. **document_audit_logs** - Audit trail

### Indexes (15 total)
- 10 indexes on `documents` table
- 5 indexes on `document_audit_logs` table
- 1 GIN index for full-text search

### Functions & Triggers
- `documents_search_vector_update()` function
- `documents_search_vector_trigger` trigger

### Foreign Keys
- `documents.userId` → `profiles.id`

## Column Name Reference

### documents table
- **camelCase** (no @map): `userId`, `scanMode`, `pageCount`, `fileUrl`, `thumbnailUrl`, `colorProfile`, `textContent`
- **snake_case** (with @map): `created_at`, `updated_at`, `deleted_at`, `is_deleted`, `search_vector`

### document_audit_logs table
- All columns use **snake_case** (all have @map directives)

### profiles table
- All columns use **snake_case** (all have @map directives)

## Expected Results

After applying the migration:
- ✅ All tables created with correct column names
- ✅ All indexes created
- ✅ Foreign key constraints active
- ✅ Full-text search functional
- ✅ No "column does not exist" errors
- ✅ All Prisma queries work correctly

## Troubleshooting

### Error: "relation already exists"
- Tables weren't fully deleted
- Run the DROP statements again

### Error: "column does not exist"
- Migration wasn't applied correctly
- Check column names match schema exactly
- Verify @map directives are respected

### Error: "foreign key constraint fails"
- Ensure `profiles` table exists before creating `documents`
- Migration order is correct (profiles → documents → document_audit_logs)

## Files Modified

1. ✅ `prisma/migrations/20250111000000_init/migration.sql` - Complete new migration
2. ✅ `src/documents/documents.service.ts` - Fixed raw SQL queries to use `is_deleted` instead of `isDeleted`
3. ✅ `prisma/schema.prisma` - Verified (no changes needed)

## Next Steps After Migration

1. Test document creation
2. Test document queries
3. Test soft deletion
4. Test full-text search
5. Test audit logging
6. Monitor for any Prisma errors

