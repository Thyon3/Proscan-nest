-- Add version field for optimistic locking
-- Play Store Requirement: Prevent race conditions in concurrent updates

-- Add version column (defaults to 1 for new records)
ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

-- Create index for version field (used in WHERE clauses)
CREATE INDEX IF NOT EXISTS "documents_version_idx" ON "public"."documents"("version");

-- Update existing records to have version = 1
UPDATE "public"."documents" 
SET "version" = 1 
WHERE "version" IS NULL;

-- Add comment for documentation
COMMENT ON COLUMN "public"."documents"."version" IS 'Optimistic locking version. Incremented on each update to prevent lost updates.';
