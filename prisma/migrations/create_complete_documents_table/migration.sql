-- Complete migration to create/update documents table with all required columns
-- This migration is idempotent - safe to run multiple times

-- Step 1: Create documents table if it doesn't exist
-- Note: Prisma schema uses @map("created_at") and @map("updated_at") for snake_case
CREATE TABLE IF NOT EXISTS "public"."documents" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Step 2: Add userId column (if not exists)
ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "userId" UUID;

-- Step 3: Add all other required columns
ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "title" TEXT NOT NULL DEFAULT 'Untitled Document';

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "fileUrl" TEXT NOT NULL DEFAULT '';

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "thumbnailUrl" TEXT;

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "format" TEXT NOT NULL DEFAULT 'pdf';

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "pageCount" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "scanMode" TEXT NOT NULL DEFAULT 'document';

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "colorProfile" TEXT NOT NULL DEFAULT 'color';

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "textContent" TEXT;

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "tags" JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Step 4: Add foreign key constraint (drop first if exists to avoid errors)
ALTER TABLE "public"."documents"
DROP CONSTRAINT IF EXISTS "documents_userId_fkey";

ALTER TABLE "public"."documents"
ADD CONSTRAINT "documents_userId_fkey" 
FOREIGN KEY ("userId") 
REFERENCES "public"."profiles"("id") 
ON DELETE CASCADE;

-- Step 5: Create indexes
DROP INDEX IF EXISTS "documents_userId_idx";
CREATE INDEX IF NOT EXISTS "documents_userId_idx" ON "public"."documents"("userId");

-- Step 6: Create composite indexes (only if columns exist)
-- Note: Using snake_case column names as per Prisma schema @map directives
DO $$
BEGIN
    -- Check if updated_at exists before creating composite index
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'documents' 
        AND column_name = 'updated_at'
    ) THEN
        DROP INDEX IF EXISTS "documents_userId_updatedAt_idx";
        CREATE INDEX IF NOT EXISTS "documents_userId_updatedAt_idx" ON "public"."documents"("userId", "updated_at");
    END IF;

    -- Check if created_at exists before creating composite index
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'documents' 
        AND column_name = 'created_at'
    ) THEN
        DROP INDEX IF EXISTS "documents_userId_createdAt_idx";
        CREATE INDEX IF NOT EXISTS "documents_userId_createdAt_idx" ON "public"."documents"("userId", "created_at");
    END IF;
    
    -- Create index on created_at as per Prisma schema
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'documents' 
        AND column_name = 'created_at'
    ) THEN
        DROP INDEX IF EXISTS "documents_created_at_idx";
        CREATE INDEX IF NOT EXISTS "documents_created_at_idx" ON "public"."documents"("created_at");
    END IF;
END $$;

-- Step 7: Update existing rows to remove default values (optional - only if you want to clean up)
-- This is safe to run even if there are no rows
UPDATE "public"."documents" 
SET "title" = 'Untitled Document' 
WHERE "title" IS NULL OR "title" = '';

UPDATE "public"."documents" 
SET "fileUrl" = '' 
WHERE "fileUrl" IS NULL;

UPDATE "public"."documents" 
SET "format" = 'pdf' 
WHERE "format" IS NULL;

UPDATE "public"."documents" 
SET "pageCount" = 1 
WHERE "pageCount" IS NULL;

UPDATE "public"."documents" 
SET "scanMode" = 'document' 
WHERE "scanMode" IS NULL;

UPDATE "public"."documents" 
SET "colorProfile" = 'color' 
WHERE "colorProfile" IS NULL;

UPDATE "public"."documents" 
SET "tags" = '[]'::jsonb 
WHERE "tags" IS NULL;

UPDATE "public"."documents" 
SET "metadata" = '{}'::jsonb 
WHERE "metadata" IS NULL;

