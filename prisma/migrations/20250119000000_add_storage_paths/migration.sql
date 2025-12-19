-- Migration: Add storage path columns for reliable file deletion
-- This migration adds filePath and thumbnailPath columns to store actual storage paths
-- instead of relying on URL extraction

-- Add filePath column (nullable for existing records)
ALTER TABLE "public"."documents" 
ADD COLUMN "file_path" VARCHAR(500);

-- Add thumbnailPath column (nullable for existing records)
ALTER TABLE "public"."documents" 
ADD COLUMN "thumbnail_path" VARCHAR(500);

-- Add indexes for performance
CREATE INDEX "documents_file_path_idx" ON "public"."documents"("file_path");
CREATE INDEX "documents_thumbnail_path_idx" ON "public"."documents"("thumbnail_path");

-- Backfill existing records: Extract paths from URLs
-- This is a best-effort migration - some paths might not be extractable
UPDATE "public"."documents"
SET "file_path" = 
  CASE 
    WHEN "fileUrl" LIKE '%/documents/%' THEN 
      SUBSTRING("fileUrl" FROM POSITION('/documents/' IN "fileUrl") + 11)
    ELSE NULL
  END
WHERE "file_path" IS NULL AND "fileUrl" IS NOT NULL;

UPDATE "public"."documents"
SET "thumbnail_path" = 
  CASE 
    WHEN "thumbnailUrl" LIKE '%/documents/%' THEN 
      SUBSTRING("thumbnailUrl" FROM POSITION('/documents/' IN "thumbnailUrl") + 11)
    ELSE NULL
  END
WHERE "thumbnail_path" IS NULL AND "thumbnailUrl" IS NOT NULL;

-- Add comments for documentation
COMMENT ON COLUMN "public"."documents"."file_path" IS 'Storage path for reliable deletion (e.g., userId/documentId.pdf)';
COMMENT ON COLUMN "public"."documents"."thumbnail_path" IS 'Storage path for thumbnail (e.g., userId/documentId_thumb.jpg)';
