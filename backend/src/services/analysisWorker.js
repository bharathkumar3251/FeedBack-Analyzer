const { getEnv } = require('../config/env');
const db = require('../config/db');
const pineconeConfig = require('../config/pinecone');
const Feedback = require('../modules/feedback/feedback.model');
const aiService = require('./aiService');
const pineconeService = require('./pineconeService');

let workerTimer = null;
let isProcessingBatch = false;
let isSyncingVectors = false;

function computeNextRetryAt(attempts, baseDelayMs) {
  const safeAttempts = Math.max(1, attempts);
  const multiplier = Math.min(safeAttempts, 5);
  return new Date(Date.now() + baseDelayMs * multiplier);
}

async function processFeedbackItem(feedbackId) {
  if (!aiService.isAiConfigured() || !db.isDatabaseConnected()) {
    return null;
  }

  const feedback = await Feedback.findById(feedbackId);
  if (!feedback || feedback.analysisStatus === 'completed') {
    return feedback;
  }

  const env = getEnv();
  const nextAttempts = (feedback.analysisAttempts || 0) + 1;

  try {
    const sentiment = await aiService.analyzeSentiment(feedback);
    feedback.sentiment = sentiment;
    feedback.analysisStatus = 'completed';
    feedback.analysisAttempts = nextAttempts;
    feedback.nextRetryAt = null;
    feedback.lastAnalysisError = null;
    await feedback.save();
    return feedback;
  } catch (error) {
    feedback.sentiment = null;
    feedback.analysisStatus = 'failed';
    feedback.analysisAttempts = nextAttempts;
    feedback.nextRetryAt = computeNextRetryAt(nextAttempts, env.aiRetryDelayMs);
    feedback.lastAnalysisError = error.message || 'AI analysis failed';
    await feedback.save();
    return feedback;
  }
}

async function processPendingReviews(limit = 10) {
  if (isProcessingBatch || !aiService.isAiConfigured() || !db.isDatabaseConnected()) {
    return 0;
  }

  isProcessingBatch = true;
  let processedCount = 0;

  try {
    const now = new Date();
    const candidates = await Feedback.find({
      analysisStatus: { $in: ['pending', 'failed'] },
      $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: now } }],
    })
      .sort({ createdAt: 1 })
      .limit(limit);

    for (const item of candidates) {
      await processFeedbackItem(item._id);
      processedCount += 1;
    }
  } finally {
    isProcessingBatch = false;
  }

  return processedCount;
}

async function syncFeedbackToPinecone(feedbackId) {
  if (!pineconeConfig.isPineconeConfigured() || !db.isDatabaseConnected()) {
    return null;
  }

  const feedback = await Feedback.findById(feedbackId).populate('product', 'name');
  if (!feedback) {
    return null;
  }

  const env = getEnv();
  const nextAttempts = (feedback.vectorSyncAttempts || 0) + 1;

  try {
    await pineconeService.upsertFeedbackDocument(feedback);
    feedback.vectorSyncStatus = 'synced';
    feedback.vectorSyncAttempts = nextAttempts;
    feedback.vectorNextRetryAt = null;
    feedback.vectorLastSyncError = null;
    await feedback.save();
    return feedback;
  } catch (error) {
    feedback.vectorSyncStatus = 'failed';
    feedback.vectorSyncAttempts = nextAttempts;
    feedback.vectorNextRetryAt = computeNextRetryAt(
      nextAttempts,
      env.pineconeSyncRetryDelayMs
    );
    feedback.vectorLastSyncError = pineconeConfig.sanitizePineconeError(error);
    await feedback.save();
    return feedback;
  }
}

async function processPendingVectorSyncs(limit = 20) {
  if (
    isSyncingVectors ||
    !pineconeConfig.isPineconeConfigured() ||
    !db.isDatabaseConnected()
  ) {
    return 0;
  }

  isSyncingVectors = true;
  let syncedCount = 0;

  try {
    const now = new Date();
    const env = getEnv();
    const candidates = await Feedback.find({
      $and: [
        {
          $or: [
            { vectorSyncStatus: { $in: ['pending', 'failed'] } },
            { vectorSyncStatus: { $exists: false } },
            { vectorSyncStatus: null },
          ],
        },
        {
          $or: [
            { vectorNextRetryAt: null },
            { vectorNextRetryAt: { $exists: false } },
            { vectorNextRetryAt: { $lte: now } },
          ],
        },
      ],
    })
      .populate('product', 'name')
      .sort({ createdAt: 1 })
      .limit(limit);

    if (candidates.length === 0) {
      return 0;
    }

    try {
      await pineconeService.upsertFeedbackBatch(candidates);
      for (const doc of candidates) {
        doc.vectorSyncStatus = 'synced';
        doc.vectorSyncAttempts = (doc.vectorSyncAttempts || 0) + 1;
        doc.vectorNextRetryAt = null;
        doc.vectorLastSyncError = null;
        await doc.save();
        syncedCount += 1;
      }
    } catch (error) {
      const sanitizedError = pineconeConfig.sanitizePineconeError(error);
      for (const doc of candidates) {
        const nextAttempts = (doc.vectorSyncAttempts || 0) + 1;
        doc.vectorSyncStatus = 'failed';
        doc.vectorSyncAttempts = nextAttempts;
        doc.vectorNextRetryAt = computeNextRetryAt(
          nextAttempts,
          env.pineconeSyncRetryDelayMs
        );
        doc.vectorLastSyncError = sanitizedError;
        await doc.save();
      }
    }
  } finally {
    isSyncingVectors = false;
  }

  return syncedCount;
}

function triggerBackgroundAnalysis(feedbackId) {
  const env = getEnv();
  if (env.nodeEnv === 'test' || !aiService.isAiConfigured()) {
    return;
  }

  setImmediate(() => {
    processFeedbackItem(feedbackId).catch((error) => {
      console.error('Background sentiment analysis error:', error.message);
    });
  });
}

function triggerBackgroundVectorSync(feedbackId) {
  const env = getEnv();
  if (env.nodeEnv === 'test' || !pineconeConfig.isPineconeConfigured()) {
    return;
  }

  setImmediate(() => {
    syncFeedbackToPinecone(feedbackId).catch((error) => {
      console.warn(
        'Background Pinecone sync error:',
        pineconeConfig.sanitizePineconeError(error)
      );
    });
  });
}

function startAnalysisWorker() {
  if (workerTimer) {
    return workerTimer;
  }
  const env = getEnv();

  // Catch up on any pre-existing unsynced reviews on startup.
  processPendingVectorSyncs().catch((error) => {
    console.warn(
      'Initial Pinecone catch-up sync failed:',
      pineconeConfig.sanitizePineconeError(error)
    );
  });

  workerTimer = setInterval(() => {
    processPendingReviews().catch((error) => {
      console.error('Analysis worker tick failed:', error.message);
    });
    processPendingVectorSyncs().catch((error) => {
      console.warn(
        'Pinecone sync worker tick failed:',
        pineconeConfig.sanitizePineconeError(error)
      );
    });
  }, env.aiWorkerIntervalMs);

  if (typeof workerTimer.unref === 'function') {
    workerTimer.unref();
  }

  return workerTimer;
}

function stopAnalysisWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  computeNextRetryAt,
  processFeedbackItem,
  processPendingReviews,
  syncFeedbackToPinecone,
  processPendingVectorSyncs,
  triggerBackgroundAnalysis,
  triggerBackgroundVectorSync,
  startAnalysisWorker,
  stopAnalysisWorker,
};
