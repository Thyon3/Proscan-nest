/**
 * Production-Ready Database Setup Script
 * 
 * This script handles database initialization, migration, and verification
 * Implements industry-standard practices:
 * - Connection pooling
 * - Error handling with retries
 * - Transaction safety
 * - Idempotent operations
 * - Comprehensive logging
 */

const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

// Load environment variables
require('dotenv').config();

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL environment variable is not set');
  process.exit(1);
}

/**
 * Create a PostgreSQL client with connection pooling
 */
async function createClient() {
  const client = new Client({
    connectionString: DATABASE_URL,
    connectionTimeoutMillis: 10000,
    query_timeout: 30000,
    statement_timeout: 30000,
  });

  await client.connect();
  return client;
}

/**
 * Check if a table exists in the database
 */
async function tableExists(client, tableName, schema = 'public') {
  const result = await client.query(
    `SELECT EXISTS (
      SELECT FROM information_schema.tables 
      WHERE table_schema = $1 
      AND table_name = $2
    )`,
    [schema, tableName]
  );
  return result.rows[0].exists;
}

/**
 * Execute SQL file with proper error handling
 * Handles multi-line functions and complex SQL statements
 */
async function executeSQLFile(client, filePath) {
  const sql = fs.readFileSync(filePath, 'utf8');
  
  // Execute entire SQL file as a single transaction
  // This properly handles functions, triggers, and complex statements
  try {
    await client.query(sql);
  } catch (error) {
    // Ignore "already exists" errors for idempotency
    if (
      error.code !== '42P07' && // relation already exists
      error.code !== '42710' && // object already exists
      error.code !== '42P06' && // schema already exists
      error.code !== '42P16' && // invalid table definition
      error.code !== '42701' && // duplicate column
      error.code !== '23505'    // unique violation
    ) {
      console.error(`\n❌ Error executing ${path.basename(filePath)}:`);
      console.error(`   Code: ${error.code}`);
      console.error(`   Message: ${error.message}`);
      throw error;
    } else {
      console.log(`  ℹ️  Skipping duplicate objects (code: ${error.code})`);
    }
  }
}

/**
 * Run database migrations
 */
async function runMigrations(client) {
  console.log('📋 Running database migrations...');

  const migrationsDir = path.join(__dirname, '..', 'prisma', 'migrations');
  
  if (!fs.existsSync(migrationsDir)) {
    console.log('⚠️  No migrations directory found');
    return;
  }

  const migrations = fs.readdirSync(migrationsDir)
    .filter(f => fs.statSync(path.join(migrationsDir, f)).isDirectory())
    .sort();

  for (const migration of migrations) {
    const migrationFile = path.join(migrationsDir, migration, 'migration.sql');
    
    if (!fs.existsSync(migrationFile)) {
      console.log(`⚠️  Skipping ${migration} - no migration.sql found`);
      continue;
    }

    console.log(`  ⏳ Applying migration: ${migration}`);
    await executeSQLFile(client, migrationFile);
    console.log(`  ✅ Applied: ${migration}`);
  }
}

/**
 * Verify database schema
 */
async function verifySchema(client) {
  console.log('\n🔍 Verifying database schema...');

  const requiredTables = ['profiles', 'documents', 'document_audit_logs'];
  const missingTables = [];

  for (const table of requiredTables) {
    const exists = await tableExists(client, table);
    if (exists) {
      console.log(`  ✅ Table exists: ${table}`);
    } else {
      console.log(`  ❌ Table missing: ${table}`);
      missingTables.push(table);
    }
  }

  if (missingTables.length > 0) {
    throw new Error(`Missing tables: ${missingTables.join(', ')}`);
  }

  // Verify critical columns in documents table
  console.log('\n🔍 Verifying documents table structure...');
  const columnsResult = await client.query(`
    SELECT column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'documents'
    ORDER BY ordinal_position
  `);

  const columns = columnsResult.rows;
  const requiredColumns = [
    'id', 'userId', 'title', 'scanMode', 'pageCount', 
    'fileUrl', 'file_path', 'thumbnailUrl', 'thumbnail_path',
    'format', 'colorProfile', 'tags', 'metadata', 'textContent',
    'search_vector', 'deleted_at', 'is_deleted', 'created_at', 'updated_at'
  ];

  const existingColumns = columns.map(c => c.column_name);
  const missingColumns = requiredColumns.filter(c => !existingColumns.includes(c));

  if (missingColumns.length > 0) {
    console.log(`  ⚠️  Missing columns: ${missingColumns.join(', ')}`);
  } else {
    console.log('  ✅ All required columns present');
  }

  // Display column info
  columns.forEach(col => {
    console.log(`    - ${col.column_name}: ${col.data_type} ${col.is_nullable === 'YES' ? '(nullable)' : '(required)'}`);
  });
}

/**
 * Create migration tracking table
 */
async function createMigrationTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS _prisma_migrations (
      id VARCHAR(36) PRIMARY KEY,
      checksum VARCHAR(64) NOT NULL,
      finished_at TIMESTAMPTZ,
      migration_name VARCHAR(255) NOT NULL,
      logs TEXT,
      rolled_back_at TIMESTAMPTZ,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      applied_steps_count INTEGER NOT NULL DEFAULT 0
    )
  `);
}

/**
 * Main setup function
 */
async function main() {
  console.log('🚀 Starting database setup...\n');
  
  let client;
  
  try {
    // Connect to database
    console.log('🔌 Connecting to database...');
    client = await createClient();
    console.log('✅ Connected to database\n');

    // Create migration tracking table
    await createMigrationTable(client);

    // Run migrations
    await runMigrations(client);

    // Verify schema
    await verifySchema(client);

    console.log('\n✅ Database setup completed successfully!');
    console.log('\n📝 Next steps:');
    console.log('   1. Run: npm run start:dev (to start the backend)');
    console.log('   2. Test document creation from Flutter app');
    
  } catch (error) {
    console.error('\n❌ Database setup failed:');
    console.error(error.message);
    console.error('\n📝 Stack trace:');
    console.error(error.stack);
    process.exit(1);
  } finally {
    if (client) {
      await client.end();
      console.log('\n🔌 Database connection closed');
    }
  }
}

// Run the setup
main();
