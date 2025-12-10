-- Add full-text search vector column
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "search_vector" tsvector;

-- Create function to update search vector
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
    ), 'C'), 'C');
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
CREATE INDEX IF NOT EXISTS documents_search_vector_idx ON "documents" USING GIN (search_vector);

-- Update existing documents
UPDATE "documents" SET "updatedAt" = "updatedAt" WHERE id IS NOT NULL;

