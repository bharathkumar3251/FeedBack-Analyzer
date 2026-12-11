const { getEnv } = require('../config/env');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const pineconeConfig = require('../config/pinecone');
const pineconeService = require('../services/pineconeService');
const Feedback = require('../modules/feedback/feedback.model');
require('../modules/products/product.model');


const BATCH_SIZE = 50;

async function backfillPinecone() {
  const env = getEnv();

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is required in backend/.env.');
  }
  if (!pineconeConfig.isPineconeConfigured()) {
    throw new Error(
      'PINECONE_API_KEY and PINECONE_INDEX are required in backend/.env.'
    );
  }

  await connectDatabase(env.mongodbUri);

  const allFeedback = await Feedback.find({})
    .populate('product', 'name')
    .sort({ createdAt: 1 });

  if (allFeedback.length === 0) {
    console.log('No feedback records found in MongoDB. Nothing to backfill.');
    return { total: 0, synced: 0 };
  }

  let synced = 0;
  for (let i = 0; i < allFeedback.length; i += BATCH_SIZE) {
    const batch = allFeedback.slice(i, i + BATCH_SIZE);
    await pineconeService.upsertFeedbackBatch(batch);

    const nowAttempts = batch.map((doc) => ({
      updateOne: {
        filter: { _id: doc._id },
        update: {
          $set: {
            vectorSyncStatus: 'synced',
            vectorNextRetryAt: null,
            vectorLastSyncError: null,
          },
          $inc: { vectorSyncAttempts: 1 },
        },
      },
    }));

    await Feedback.bulkWrite(nowAttempts);
    synced += batch.length;
  }

  const { indexName, namespace } = pineconeConfig.getPineconeConfig();
  console.log(
    `Backfilled ${synced} feedback document(s) to Pinecone index "${indexName}" (namespace: "${namespace}").`
  );

  return { total: allFeedback.length, synced };
}

if (require.main === module) {
  backfillPinecone()
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error(
        'Pinecone backfill failed:',
        pineconeConfig.sanitizePineconeError(error)
      );
      await disconnectDatabase();
      process.exit(1);
    });
}

module.exports = { backfillPinecone };
