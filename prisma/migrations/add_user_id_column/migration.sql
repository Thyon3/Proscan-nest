-- Add userId column to documents table if it doesn't exist
ALTER TABLE "public"."documents" 
ADD COLUMN IF NOT EXISTS "userId" UUID;

-- Add foreign key constraint
ALTER TABLE "public"."documents"
ADD CONSTRAINT "documents_userId_fkey" 
FOREIGN KEY ("userId") 
REFERENCES "public"."profiles"("id") 
ON DELETE CASCADE;

-- Create index on userId
CREATE INDEX IF NOT EXISTS "documents_userId_idx" ON "public"."documents"("userId");

-- Create composite indexes
CREATE INDEX IF NOT EXISTS "documents_userId_updatedAt_idx" ON "public"."documents"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "documents_userId_createdAt_idx" ON "public"."documents"("userId", "createdAt");

