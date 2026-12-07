const path = require('path');
const dotenv = require('../backend/node_modules/dotenv');
const mongoose = require('../backend/node_modules/mongoose');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', 'backend', '.env') });

async function runDatabaseLifecycleTest() {
  console.log('=== STACKMATCH LIVE DATABASE AUDIT & CRUD VALIDATION ===\n');
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[FAIL] MONGODB_URI environment variable is missing.');
    process.exit(1);
  }
  console.log('[PASS] MONGODB_URI environment variable is present (redacted for security)');

  // 1. Connection test
  const startConnect = Date.now();
  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      dbName: 'stackmatch'
    });
    const connectDuration = Date.now() - startConnect;
    console.log(`[PASS] MongoDB Atlas connection established successfully (${connectDuration}ms)`);
    console.log(`[PASS] Connection readyState: ${mongoose.connection.readyState} (1 = connected)`);
    console.log(`[PASS] Target Database: ${mongoose.connection.db ? mongoose.connection.db.databaseName : 'stackmatch'}`);
  } catch (err) {
    console.error(`[FAIL] Failed to connect to MongoDB Atlas: ${err.message}`);
    process.exit(1);
  }

  // 2. Define schema & model for disposable test
  const testUserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    role: { type: String, default: 'user' },
    onboardingCompleted: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
  });

  const DisposableTestUser = mongoose.models.DisposableTestUser || mongoose.model('DisposableTestUser', testUserSchema);

  const testEmail = `qa_audit_${Date.now()}@stackmatch.dev`;
  let testId = null;

  try {
    // 3. Create test record
    console.log('\n--- Testing CRUD Lifecycle (Disposable Test Record) ---');
    const created = await DisposableTestUser.create({
      name: 'QA Audit Disposable User',
      email: testEmail,
      passwordHash: '$2a$10$abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnopqr',
      role: 'qa-tester',
      onboardingCompleted: false
    });
    testId = created._id;
    console.log(`[PASS] CREATE: Created disposable record with ID ${testId} and email ${testEmail}`);

    // 4. Read test record
    const found = await DisposableTestUser.findOne({ email: testEmail });
    if (found && found.name === 'QA Audit Disposable User') {
      console.log(`[PASS] READ: Successfully read back record for ${testEmail}`);
    } else {
      throw new Error('Read verification failed; record not found or properties mismatched');
    }

    // 5. Update test record
    const updated = await DisposableTestUser.findByIdAndUpdate(
      testId,
      { onboardingCompleted: true, role: 'qa-verified' },
      { new: true }
    );
    if (updated && updated.onboardingCompleted === true && updated.role === 'qa-verified') {
      console.log(`[PASS] UPDATE: Successfully updated record attributes (onboardingCompleted=true, role=qa-verified)`);
    } else {
      throw new Error('Update verification failed');
    }

    // 6. Delete test record
    const deleted = await DisposableTestUser.findByIdAndDelete(testId);
    if (deleted) {
      console.log(`[PASS] DELETE: Successfully deleted disposable record ID ${testId}`);
    } else {
      throw new Error('Delete operation failed to return deleted record');
    }

    // 7. Verify deletion
    const verifyDeleted = await DisposableTestUser.findById(testId);
    if (verifyDeleted === null) {
      console.log(`[PASS] VERIFY PURGE: Confirmed record is completely removed from database`);
    } else {
      throw new Error('Record still exists after delete operation');
    }

    console.log('\n--- Read-Only Existing Collections Inspection ---');
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log(`[PASS] Active Collections discovered: ${collections.map(c => c.name).join(', ')}`);

  } catch (err) {
    console.error(`[FAIL] CRUD verification failed: ${err.message}`);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('[PASS] Graceful MongoDB disconnection completed.');
  }

  console.log('\n=== Database Audit & CRUD Validation Completed Successfully ===');
}

runDatabaseLifecycleTest();
