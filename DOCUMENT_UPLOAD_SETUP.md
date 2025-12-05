# Document Upload & Cloud Sync Setup Guide

This guide explains how to set up the complete document upload and cloud sync system for ThyScan.

## Overview

The system consists of:
1. **Supabase Storage** - Stores PDF/DOCX files and thumbnails
2. **NestJS Backend** - Stores document metadata in PostgreSQL
3. **Flutter App** - Uploads files and syncs metadata automatically

## Prerequisites

- Supabase project with Storage enabled
- PostgreSQL database (via Supabase or standalone)
- NestJS backend running
- Flutter app configured

## Step 1: Supabase Storage Setup

### 1.1 Create Storage Bucket

1. Go to your Supabase Dashboard
2. Navigate to **Storage** → **Buckets**
3. Click **New Bucket**
4. Configure:
   - **Name**: `documents`
   - **Public**: `Yes` (or use signed URLs)
   - **File size limit**: `50 MB` (adjust as needed)
   - **Allowed MIME types**: 
     - `application/pdf`
     - `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
     - `image/jpeg`
     - `image/png`

### 1.2 Set Up Storage Policies

Create Row Level Security (RLS) policies:

```sql
-- Allow authenticated users to upload their own files
CREATE POLICY "Users can upload their own documents"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Allow authenticated users to read their own files
CREATE POLICY "Users can read their own documents"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Allow authenticated users to update their own files
CREATE POLICY "Users can update their own documents"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Allow authenticated users to delete their own files
CREATE POLICY "Users can delete their own documents"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);
```

### 1.3 Storage Path Structure

Files are stored as:
```
documents/
  {user_id}/
    {document_id}.pdf
    {document_id}_thumb.jpg
```

## Step 2: Backend Setup

### 2.1 Environment Variables

Add to your backend `.env` file:

```env
# Supabase Configuration (for JWT verification)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/thyscan?schema=public

# Server
PORT=3000
NODE_ENV=development

# CORS
ALLOWED_ORIGINS=*
```

### 2.2 Database Migration

Run Prisma migrations to create the Document table:

```bash
cd ThyscanBackend/thyscan-backend
npx prisma migrate dev --name add_document_fields
```

Or if you prefer to generate the client first:

```bash
npx prisma generate
npx prisma migrate dev
```

### 2.3 Verify Schema

Check that your `prisma/schema.prisma` includes:

```prisma
model Document {
  id           String    @id @default(uuid())
  userId       String    @db.Uuid
  title        String
  fileUrl      String
  thumbnailUrl String?
  format       String
  pageCount    Int
  scanMode     String
  colorProfile String    @default("color")
  textContent  String?
  tags         Json      @default("[]")
  metadata     Json      @default("{}")
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  user Profile @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([userId, updatedAt])
  @@index([userId, createdAt])
  @@map("documents")
}
```

## Step 3: Flutter App Setup

### 3.1 Environment Variables

Add to your Flutter `.env` file:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
GOOGLE_WEB_CLIENT_ID=your-google-client-id
BACKEND_API_URL=http://localhost:3000
```

For production, use your deployed backend URL:
```env
BACKEND_API_URL=https://your-backend-api.com
```

### 3.2 Regenerate Environment Files

After updating `.env`, regenerate the obfuscated code:

```bash
cd thyscan
flutter pub run build_runner build --delete-conflicting-outputs
```

### 3.3 Install Dependencies

The following packages should already be in `pubspec.yaml`:
- `http: ^1.2.2`
- `connectivity_plus: ^6.0.5`
- `supabase_flutter: ^2.10.3`

If not, add them and run:

```bash
flutter pub get
```

## Step 4: Testing

### 4.1 Test Backend API

Start the backend:

```bash
cd ThyscanBackend/thyscan-backend
npm run start:dev
```

Test the endpoints:

```bash
# Get auth token from Flutter app (check logs)
TOKEN="your-supabase-jwt-token"

# Create a document
curl -X POST http://localhost:3000/api/documents \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "test-doc-id",
    "title": "Test Document",
    "fileUrl": "https://your-project.supabase.co/storage/v1/object/public/documents/user-id/test-doc-id.pdf",
    "format": "pdf",
    "pageCount": 1,
    "scanMode": "document",
    "colorProfile": "color",
    "tags": ["test"],
    "metadata": {}
  }'

# List documents
curl -X GET http://localhost:3000/api/documents \
  -H "Authorization: Bearer $TOKEN"

# Sync documents
curl -X GET "http://localhost:3000/api/documents/sync?since=2024-01-01T00:00:00Z" \
  -H "Authorization: Bearer $TOKEN"
```

### 4.2 Test Flutter Upload

1. Run the Flutter app
2. Sign in with a test account
3. Scan/create a document
4. Check logs for upload progress:
   - `DocumentUploadService` logs
   - Supabase Storage upload confirmation
   - Backend API sync confirmation

### 4.3 Verify Upload

1. Check Supabase Storage:
   - Go to Storage → documents bucket
   - Verify files are uploaded to `{user_id}/{document_id}.pdf`

2. Check Backend Database:
   ```sql
   SELECT * FROM documents WHERE "userId" = 'your-user-id';
   ```

3. Check Backend Logs:
   - Should see document creation logs
   - No errors

## Step 5: Production Deployment

### 5.1 Backend

1. Set environment variables:
   - `NODE_ENV=production`
   - `SUPABASE_URL` (production Supabase project)
   - `SUPABASE_ANON_KEY` (production key)
   - `DATABASE_URL` (production database)
   - `ALLOWED_ORIGINS` (your app domains)

2. Run migrations:
   ```bash
   npx prisma migrate deploy
   ```

3. Build and deploy:
   ```bash
   npm run build
   npm run start:prod
   ```

### 5.2 Flutter

1. Update `.env` with production URLs
2. Regenerate environment files
3. Build release:
   ```bash
   flutter build apk --release  # Android
   flutter build ios --release  # iOS
   ```

## Features

### ✅ Automatic Upload
- Documents upload automatically after local save
- Non-blocking (doesn't slow down app)
- Background processing

### ✅ Offline Support
- Documents saved locally first
- Queued for upload when offline
- Automatic retry when online

### ✅ Retry Logic
- Exponential backoff (5s, 10s, 20s)
- Max 3 attempts per document
- Failed uploads remain in queue

### ✅ Progress Tracking
- Real-time upload progress
- Status updates (uploading, syncing, completed)
- Error reporting

### ✅ Conflict Resolution
- Uses `updatedAt` timestamp
- Backend handles upserts
- No duplicate documents

## Troubleshooting

### Upload Fails Immediately

**Check:**
1. User is authenticated (`AuthService.instance.currentUser != null`)
2. Network connectivity
3. Supabase Storage bucket exists and is accessible
4. Storage policies allow user access

### Backend API Errors

**Check:**
1. Backend is running
2. `BACKEND_API_URL` is correct in Flutter `.env`
3. JWT token is valid (not expired)
4. Backend logs for detailed errors

### Documents Not Appearing in Database

**Check:**
1. Backend logs for webhook/API calls
2. Database connection
3. Prisma migrations applied
4. User ID matches between Flutter and backend

### Storage Upload Works But Metadata Sync Fails

**Check:**
1. Backend API endpoint is accessible
2. JWT token in Authorization header
3. Request body format matches DTO
4. Backend validation errors in logs

## API Endpoints

### POST `/api/documents`
Create a new document

**Headers:**
- `Authorization: Bearer <supabase-jwt>`
- `Content-Type: application/json`

**Body:**
```json
{
  "id": "uuid",
  "title": "Document Title",
  "fileUrl": "https://...",
  "thumbnailUrl": "https://...",
  "format": "pdf",
  "pageCount": 5,
  "scanMode": "document",
  "colorProfile": "color",
  "textContent": "...",
  "tags": ["tag1", "tag2"],
  "metadata": {"key": "value"}
}
```

### GET `/api/documents`
List all documents for authenticated user

**Query Params:**
- `page` (default: 0)
- `pageSize` (default: 20)

### GET `/api/documents/sync`
Get documents updated since timestamp

**Query Params:**
- `since` (ISO 8601 timestamp)

### GET `/api/documents/:id`
Get single document by ID

### PUT `/api/documents/:id`
Update document

### DELETE `/api/documents/:id`
Delete document

## Security

- ✅ JWT authentication required for all endpoints
- ✅ Users can only access their own documents
- ✅ Storage policies enforce user isolation
- ✅ Input validation via DTOs
- ✅ SQL injection protection (Prisma)

## Performance

- ✅ Background uploads (non-blocking)
- ✅ Batch processing when online
- ✅ Efficient database queries with indexes
- ✅ Connection pooling (Prisma)
- ✅ Retry with exponential backoff

## Next Steps

1. Set up monitoring/alerting for failed uploads
2. Implement document versioning
3. Add document sharing features
4. Implement document search
5. Add analytics for upload success rates

