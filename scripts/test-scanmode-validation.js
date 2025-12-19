/**
 * Test Script: ScanMode Validation Fix
 * 
 * Tests that all Flutter scan modes are now accepted by the backend
 * Verifies validation errors are clear and actionable
 */

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000';
const TEST_USER_ID = process.env.TEST_USER_ID || 'c5bce5f9-38b1-4096-845c-04b0bfaba211';
const TEST_AUTH_TOKEN = process.env.TEST_AUTH_TOKEN;

// All scan modes from Flutter app
const ALL_SCAN_MODES = [
  'document',
  'idCard',
  'book',
  'excel',
  'slides',
  'word',
  'translate',
  'scanCode',
  'text',
  'timestamp',    // Previously missing - this was causing 400 errors
  'extractText',  // Previously missing
  'question',     // Previously missing
];

/**
 * Create test document payload with specific scanMode
 */
function createTestPayload(scanMode) {
  const documentId = uuidv4();
  
  return {
    id: documentId,
    title: `Test Document - ${scanMode}`,
    fileUrl: `https://example.supabase.co/storage/v1/object/public/documents/${TEST_USER_ID}/${documentId}.pdf`,
    filePath: `${TEST_USER_ID}/${documentId}.pdf`,
    thumbnailUrl: `https://example.supabase.co/storage/v1/object/public/documents/${TEST_USER_ID}/${documentId}_thumb.jpg`,
    thumbnailPath: `${TEST_USER_ID}/${documentId}_thumb.jpg`,
    format: 'pdf',
    pageCount: 1,
    scanMode: scanMode,
    colorProfile: 'color',
    tags: [scanMode],
    metadata: {
      testMode: 'validation',
      scanMode: scanMode,
    },
  };
}

/**
 * Test document creation with specific scanMode
 */
async function testScanMode(scanMode) {
  const payload = createTestPayload(scanMode);
  
  try {
    const response = await axios.post(
      `${API_BASE_URL}/api/documents`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          ...(TEST_AUTH_TOKEN && { Authorization: `Bearer ${TEST_AUTH_TOKEN}` }),
        },
      }
    );
    
    return {
      scanMode,
      success: true,
      statusCode: response.status,
      documentId: response.data.id,
    };
  } catch (error) {
    if (error.response) {
      return {
        scanMode,
        success: false,
        statusCode: error.response.status,
        error: error.response.data,
      };
    } else {
      return {
        scanMode,
        success: false,
        error: error.message,
      };
    }
  }
}

/**
 * Test invalid scanMode (should be rejected)
 */
async function testInvalidScanMode() {
  const payload = createTestPayload('invalid_mode_xyz');
  
  try {
    await axios.post(`${API_BASE_URL}/api/documents`, payload, {
      headers: {
        'Content-Type': 'application/json',
        ...(TEST_AUTH_TOKEN && { Authorization: `Bearer ${TEST_AUTH_TOKEN}` }),
      },
    });
    
    return {
      scanMode: 'invalid_mode_xyz',
      success: false,
      shouldReject: true,
      message: 'ERROR: Invalid scanMode was accepted (should have been rejected)',
    };
  } catch (error) {
    if (error.response && error.response.status === 400) {
      return {
        scanMode: 'invalid_mode_xyz',
        success: true,
        shouldReject: true,
        message: 'Correctly rejected invalid scanMode',
        errorDetails: error.response.data,
      };
    } else {
      return {
        scanMode: 'invalid_mode_xyz',
        success: false,
        error: error.message,
      };
    }
  }
}

/**
 * Main test suite
 */
async function runTests() {
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║   ScanMode Validation Fix - Test Suite                   ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log();
  console.log(`📍 API Base URL: ${API_BASE_URL}`);
  console.log(`👤 Test User ID: ${TEST_USER_ID}`);
  console.log(`🔑 Auth Token: ${TEST_AUTH_TOKEN ? 'Provided' : 'Not provided (may fail auth)'}`);
  console.log();
  console.log('═══════════════════════════════════════════════════════════');
  console.log('Testing All Valid ScanModes');
  console.log('═══════════════════════════════════════════════════════════');
  console.log();

  const results = [];
  let successCount = 0;
  let failCount = 0;

  // Test all valid scan modes
  for (const scanMode of ALL_SCAN_MODES) {
    process.stdout.write(`Testing "${scanMode}"... `);
    
    const result = await testScanMode(scanMode);
    results.push(result);
    
    if (result.success) {
      console.log(`✅ SUCCESS (${result.statusCode})`);
      successCount++;
    } else {
      console.log(`❌ FAILED (${result.statusCode || 'N/A'})`);
      if (result.error) {
        console.log(`   Error: ${JSON.stringify(result.error).substring(0, 100)}...`);
      }
      failCount++;
    }
  }

  console.log();
  console.log('═══════════════════════════════════════════════════════════');
  console.log('Testing Invalid ScanMode (Should Be Rejected)');
  console.log('═══════════════════════════════════════════════════════════');
  console.log();

  // Test invalid scan mode
  const invalidResult = await testInvalidScanMode();
  console.log(`Testing "invalid_mode_xyz"... ${invalidResult.success ? '✅ SUCCESS' : '❌ FAILED'}`);
  console.log(`   ${invalidResult.message}`);
  if (invalidResult.errorDetails) {
    console.log(`   Error Message: ${JSON.stringify(invalidResult.errorDetails.message)}`);
  }

  console.log();
  console.log('═══════════════════════════════════════════════════════════');
  console.log('Test Results Summary');
  console.log('═══════════════════════════════════════════════════════════');
  console.log();
  console.log(`Total Tests: ${ALL_SCAN_MODES.length}`);
  console.log(`✅ Successful: ${successCount}`);
  console.log(`❌ Failed: ${failCount}`);
  console.log();

  // Previously problematic modes
  const problematicModes = ['timestamp', 'extractText', 'question'];
  const problematicResults = results.filter(r => problematicModes.includes(r.scanMode));
  
  console.log('Previously Problematic Modes (Were Causing 400 Errors):');
  problematicResults.forEach(r => {
    const status = r.success ? '✅ NOW WORKS' : '❌ STILL FAILING';
    console.log(`   - ${r.scanMode.padEnd(15)} ${status}`);
  });

  console.log();
  
  if (failCount === 0 && invalidResult.success) {
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║   ✅ ALL TESTS PASSED - FIX IS WORKING!                  ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log();
    console.log('✨ Production Impact:');
    console.log('   - All Flutter scan modes are now accepted');
    console.log('   - Documents will be saved to PostgreSQL successfully');
    console.log('   - No more 400 Bad Request errors for timestamp/extractText/question');
    console.log('   - Backward compatible with existing scan modes');
    return 0;
  } else {
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║   ⚠️  SOME TESTS FAILED - CHECK CONFIGURATION            ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log();
    console.log('Troubleshooting:');
    console.log('   1. Ensure backend server is running (npm run start:dev)');
    console.log('   2. Check DATABASE_URL is configured correctly');
    console.log('   3. Verify authentication token if using auth');
    console.log('   4. Check backend logs for detailed error messages');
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
