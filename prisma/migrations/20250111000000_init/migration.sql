-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable: profiles
CREATE TABLE "profiles" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "full_name" TEXT,
    "avatar_url" TEXT,
    "is_pro" BOOLEAN NOT NULL DEFAULT false,
    "subscription_end_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable: documents
-- Note: id is TEXT (not UUID) because schema uses String @id @default(uuid()) without @db.Uuid
-- Fields without @map use camelCase (userId, scanMode, etc.)
-- Fields with @map use snake_case (created_at, updated_at, etc.)
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "scanMode" TEXT NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "format" TEXT NOT NULL DEFAULT 'pdf',
    "colorProfile" TEXT NOT NULL DEFAULT 'color',
    "tags" JSONB DEFAULT '[]',
    "metadata" JSONB DEFAULT '{}',
    "textContent" TEXT,
    "search_vector" tsvector,
    "deleted_at" TIMESTAMP(3),
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable: document_audit_logs
CREATE TABLE "document_audit_logs" (
    "id" TEXT NOT NULL,
    "document_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "old_data" JSONB,
    "new_data" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: profiles email unique
CREATE UNIQUE INDEX "profiles_email_key" ON "profiles"("email");

-- CreateIndex: documents userId (single column)
CREATE INDEX "documents_userId_idx" ON "documents"("userId");

-- CreateIndex: documents created_at (single column)
CREATE INDEX "documents_created_at_idx" ON "documents"("created_at");

-- CreateIndex: documents userId + is_deleted (composite)
CREATE INDEX "documents_userId_is_deleted_idx" ON "documents"("userId", "is_deleted");

-- CreateIndex: documents deleted_at (single column)
CREATE INDEX "documents_deleted_at_idx" ON "documents"("deleted_at");

-- CreateIndex: documents userId + is_deleted + created_at (composite)
CREATE INDEX "documents_userId_is_deleted_created_at_idx" ON "documents"("userId", "is_deleted", "created_at");

-- CreateIndex: documents userId + is_deleted + scanMode (composite)
CREATE INDEX "documents_userId_is_deleted_scanMode_idx" ON "documents"("userId", "is_deleted", "scanMode");

-- CreateIndex: documents userId + is_deleted + title (composite)
CREATE INDEX "documents_userId_is_deleted_title_idx" ON "documents"("userId", "is_deleted", "title");

-- CreateIndex: documents userId + is_deleted + pageCount (composite)
CREATE INDEX "documents_userId_is_deleted_pageCount_idx" ON "documents"("userId", "is_deleted", "pageCount");

-- CreateIndex: documents userId + is_deleted + created_at + scanMode (composite)
CREATE INDEX "documents_userId_is_deleted_created_at_scanMode_idx" ON "documents"("userId", "is_deleted", "created_at", "scanMode");

-- CreateIndex: document_audit_logs document_id
CREATE INDEX "document_audit_logs_document_id_idx" ON "document_audit_logs"("document_id");

-- CreateIndex: document_audit_logs user_id
CREATE INDEX "document_audit_logs_user_id_idx" ON "document_audit_logs"("user_id");

-- CreateIndex: document_audit_logs action
CREATE INDEX "document_audit_logs_action_idx" ON "document_audit_logs"("action");

-- CreateIndex: document_audit_logs created_at
CREATE INDEX "document_audit_logs_created_at_idx" ON "document_audit_logs"("created_at");

-- CreateIndex: document_audit_logs user_id + action (composite)
CREATE INDEX "document_audit_logs_user_id_action_idx" ON "document_audit_logs"("user_id", "action");

-- AddForeignKey: documents -> profiles
ALTER TABLE "documents" ADD CONSTRAINT "documents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create full-text search function for documents
CREATE OR REPLACE FUNCTION documents_search_vector_update()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW."textContent", '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW."scanMode", '')), 'C') ||
    setweight(to_tsvector('english', COALESCE(
      (SELECT string_agg(value::text, ' ')
       FROM jsonb_array_elements_text(NEW.tags::jsonb)), ''
    )), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update search vector
DROP TRIGGER IF EXISTS documents_search_vector_trigger ON "documents";
CREATE TRIGGER documents_search_vector_trigger
  BEFORE INSERT OR UPDATE ON "documents"
  FOR EACH ROW
  EXECUTE FUNCTION documents_search_vector_update();

-- Create GIN index for fast full-text search
CREATE INDEX documents_search_vector_idx ON "documents" USING GIN (search_vector);
