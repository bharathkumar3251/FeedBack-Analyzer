const Feedback = require('./feedback.model');
const Product = require('../products/product.model');
const pineconeConfig = require('../../config/pinecone');
const pineconeService = require('../../services/pineconeService');
const { AppError, asyncHandler } = require('../../utils/errors');
const {
  triggerBackgroundAnalysis,
  triggerBackgroundVectorSync,
  syncFeedbackToPinecone,
} = require('../../services/analysisWorker');
const {
  validateObjectId,
  validateCreateFeedbackPayload,
  validateFeedbackFilters,
  validateUpdateFeedbackPayload,
} = require('./feedback.validation');

const createFeedback = asyncHandler(async (req, res) => {
  const rawProductId = req.body?.productId ?? req.body?.product;
  validateObjectId(rawProductId, 'productId');

  const product = await Product.findById(rawProductId);
  if (!product) {
    throw new AppError(400, 'Selected product was not found.');
  }

  const payload = validateCreateFeedbackPayload(req.body, product);
  const created = await Feedback.create(payload);
  await created.populate('product', 'name models');

  triggerBackgroundAnalysis(created._id);
  triggerBackgroundVectorSync(created._id);

  res.status(201).json({
    message: 'Thanks! Your feedback has been submitted.',
    feedback: created,
  });
});

const listFeedback = asyncHandler(async (req, res) => {
  const filter = validateFeedbackFilters(req.query);
  const items = await Feedback.find(filter)
    .populate('product', 'name models')
    .sort({ createdAt: -1 })
    .lean();

  res.status(200).json({
    feedback: items,
    total: items.length,
  });
});

const updateFeedback = asyncHandler(async (req, res) => {
  const id = validateObjectId(req.params.id, 'feedback ID');
  const existing = await Feedback.findById(id);
  if (!existing) {
    throw new AppError(404, 'Feedback entry not found.');
  }

  const product = await Product.findById(existing.product);
  if (!product) {
    throw new AppError(404, 'Associated product not found.');
  }

  const updates = validateUpdateFeedbackPayload(req.body, product);
  Object.assign(existing, updates);
  existing.vectorSyncStatus = 'pending';
  existing.vectorNextRetryAt = null;
  await existing.save();

  if (process.env.NODE_ENV !== 'test' && pineconeConfig.isPineconeConfigured()) {
    await syncFeedbackToPinecone(existing._id).catch((error) => {
      console.warn(
        'Pinecone sync after edit failed, queued for retry:',
        pineconeConfig.sanitizePineconeError(error)
      );
    });
  }

  await existing.populate('product', 'name models');

  res.status(200).json({
    message: 'Feedback updated successfully.',
    feedback: existing,
  });
});

const deleteFeedback = asyncHandler(async (req, res) => {
  const id = validateObjectId(req.params.id, 'feedback ID');
  const deleted = await Feedback.findByIdAndDelete(id);
  if (!deleted) {
    throw new AppError(404, 'Feedback entry not found.');
  }

  if (process.env.NODE_ENV !== 'test' && pineconeConfig.isPineconeConfigured()) {
    await pineconeService
      .deleteFeedbackDocument(deleted._id)
      .catch((error) => {
        console.warn(
          'Pinecone delete failed after MongoDB deletion:',
          pineconeConfig.sanitizePineconeError(error)
        );
      });
  }

  res.status(200).json({
    message: 'Feedback deleted successfully.',
    id: deleted._id.toString(),
  });
});

module.exports = {
  createFeedback,
  listFeedback,
  updateFeedback,
  deleteFeedback,
};
