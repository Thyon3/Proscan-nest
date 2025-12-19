/**
 * Test Script: User Auto-Sync Functionality
 * 
 * Tests that Supabase-authenticated users are automatically synced to backend database
 * Verifies document creation works after auto-sync
 */

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000';
const TEST_AUTH_TOKEN = process.env.TEST_AUTH_TOKEN;

if (!TEST_AUTH_TOKEN) {
  console.error('❌ ERROR: TEST_AUTH_TOKEN environment variable is required');
  console.error('Please set a valid Supabase JWT token:');
  console.error('   export TEST_AUTH_TOKEN="your-jwt-token"');
  process.exit(1);
}

/**
 * Create test document payload
 */
function createTestDocumentPayload() {
  const documentId = uuidv4();
  
  return {
    id: documentId,
    title: `User Sync Test Document ${new Date().toISOString()}`,
    fileUrl: `https://example.supabase.co/storage/v1/object/public/documents/test/${documentId}.pdf`,
    filePath: `test/${documentId}.pdf`,
    thumbnailUrl: `https://example.supabase.co/storage/v1/object/public/documents/test/${documentId}_thumb.jpg`,
    thumbnailPath: `test/${documentId}_thumb.jpg`,
    format: 'pdf',
    pageCount: 1,
    scanMode: 'document',
    colorProfile: 'color',
    tags: ['test', 'user-sync'],
    metadata: {
      testMode: 'user-sync',
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Test 1: Verify JWT authentication works
 */
async function testAuthentication() {
  console.log('📝 Test 1: Verifying JWT authentication...');
  
  try {
    // Make any authenticated request to trigger auth guard
    const response = await axios.get(
      `${API_BASE_URL}/api/documents`,
      {
        headers: {
          'Authorization': `Bearer ${TEST_AUTH_TOKEN}`,
        },
      }
    );
    
    console.log('✅ Authentication successful');
    console.log(`   Status: ${response.status}`);
    return { success: true, userId: response.data.userId };
  } catch (error) {
    if (error.response) {
      console.log('❌ Authentication failed');
      console.log(`   Status: ${error.response.status}`);
      console.log(`   Error: ${JSON.stringify(error.response.data)}`);
      return { success: false, error: error.response.data };
    } else {
      console.log('❌ Request failed');
      console.log(`   Error: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

/**
 * Test 2: Create document (should trigger user auto-sync if needed)
 */
async function testDocumentCreation() {
  console.log('\n📝 Test 2: Creating document (tests user auto-sync)...');
  
  const payload = createTestDocumentPayload();
  
  try {
    const response = await axios.post(
      `${API_BASE_URL}/api/documents`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${TEST_AUTH_TOKEN}`,
        },
      }
    );
    
    console.log('✅ Document created successfully');
    console.log(`   Document ID: ${response.data.id}`);
    console.log(`   Title: ${response.data.title}`);
    console.log(`   User ID: ${response.data.userId}`);
    console.log(`   Status: ${response.status}`);
    
    return { 
      success: true, 
      documentId: response.data.id,
      userId: response.data.userId 
    };
  } catch (error) {
    if (error.response) {
      console.log('❌ Document creation failed');
      console.log(`   Status: ${error.response.status}`);
      console.log(`   Error: ${JSON.stringify(error.response.data, null, 2)}`);
      
      // Check if it's still a "User not found" error
      if (error.response.status === 404 && 
          JSON.stringify(error.response.data).includes('User')) {
        console.log('\n⚠️  CRITICAL: Still getting "User not found" error!');
        console.log('   This means the auto-sync fix is not working.');
      }
      
      return { success: false, error: error.response.data };
    } else {
      console.log('❌ Request failed');
      console.log(`   Error: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

/**
 * Test 3: Retrieve document (verify it was saved)
 */
async function testDocumentRetrieval(documentId) {
  console.log('\n📝 Test 3: Retrieving document...');
  
  try {
    const response = await axios.get(
      `${API_BASE_URL}/api/documents/${documentId}`,
      {
        headers: {
          'Authorization': `Bearer ${TEST_AUTH_TOKEN}`,
        },
      }
    );
    
    console.log('✅ Document retrieved successfully');
    console.log(`   Document ID: ${response.data.id}`);
    console.log(`   Title: ${response.data.title}`);
    
    return { success: true, document: response.data };
  } catch (error) {
    if (error.response) {
      console.log('❌ Document retrieval failed');
      console.log(`   Status: ${error.response.status}`);
      console.log(`   Error: ${JSON.stringify(error.response.data)}`);
      return { success: false, error: error.response.data };
    } else {
      console.log('❌ Request failed');
      console.log(`   Error: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

/**
 * Main test suite
 */
async function runTests() {
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║   User Auto-Sync Test Suite                              ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log();
  console.log(`📍 API Base URL: ${API_BASE_URL}`);
  console.log(`🔑 Auth Token: ${TEST_AUTH_TOKEN.substring(0, 20)}...`);
  console.log();
  console.log('═══════════════════════════════════════════════════════════');
  console.log('Testing User Auto-Sync Flow');
  console.log('═══════════════════════════════════════════════════════════');
  console.log();

  let allTestsPassed = true;

  // Test 1: Authentication
  const authResult = await testAuthentication();
  if (!authResult.success) {
    console.log('\n❌ Authentication test failed - cannot proceed');
    allTestsPassed = false;
    return 1;
  }

  // Test 2: Document creation (triggers user auto-sync)
  const createResult = await testDocumentCreation();
  if (!createResult.success) {
    console.log('\n❌ Document creation test failed');
    allTestsPassed = false;
  }

  // Test 3: Document retrieval (if creation succeeded)
  if (createResult.success && createResult.documentId) {
    const retrieveResult = await testDocumentRetrieval(createResult.documentId);
    if (!retrieveResult.success) {
      console.log('\n❌ Document retrieval test failed');
      allTestsPassed = false;
    }
  }

  console.log();
  console.log('═══════════════════════════════════════════════════════════');
  console.log('Test Results Summary');
  console.log('═══════════════════════════════════════════════════════════');
  console.log();

  if (allTestsPassed && createResult.success) {
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║   ✅ ALL TESTS PASSED - USER AUTO-SYNC WORKING!          ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log();
    console.log('✨ What this means:');
    console.log('   ✅ Supabase JWT authentication working');
    console.log('   ✅ User auto-synced to backend database');
    console.log('   ✅ Document created successfully');
    console.log('   ✅ No more "User not found" errors!');
    console.log();
    console.log('🎯 Production Impact:');
    console.log('   - Users authenticated via Supabase Auth work immediately');
    console.log('   - No manual user registration needed');
    console.log('   - Automatic profile sync on first access');
    console.log('   - User IDs consistent between Supabase and backend');
    return 0;
  } else {
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║   ⚠️  SOME TESTS FAILED - CHECK CONFIGURATION            ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log();
    console.log('Troubleshooting:');
    console.log('   1. Ensure backend server is running (npm run start:dev)');
    console.log('   2. Check DATABASE_URL is configured correctly');
    console.log('   3. Verify Supabase Auth token is valid and not expired');
    console.log('   4. Check backend logs for detailed error messages');
    console.log('   5. Ensure PrismaService is injected in SupabaseAuthGuard');
    return 1;
  }
}

// Run tests
runTests()
  .then(exitCode => process.exit(exitCode))
  .catch(error => {
    console.error('Test suite error:', error);
    process.exit(1);
  });
