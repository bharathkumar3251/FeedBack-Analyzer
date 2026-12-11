const mongoose = require('mongoose');
const {
  CATEGORIES,
  FEEDBACK_TYPES,
  RESOLUTION_STATUSES,
} = require('../../constants/feedback');
const { AppError } = require('../../utils/errors');

function normalizeOptionalString(value, fieldLabel, maxLength) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppError(400, `${fieldLabel} must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (maxLength && trimmed.length > maxLength) {
    throw new AppError(
      400,
      `${fieldLabel} must be at most ${maxLength} characters.`
    );
  }
  return trimmed;
}

function validateOptionalRating(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
    throw new AppError(
      400,
      'Overall rating must be a whole number between 1 and 5.'
    );
  }
  return parsed;
}

function validateObjectId(id, label = 'ID') {
  if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label}.`);
  }
  return id;
}

function validateCreateFeedbackPayload(body, product) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Request body must be a JSON object.');
  }

  if (
    Object.prototype.hasOwnProperty.call(body, 'sentiment') ||
    Object.prototype.hasOwnProperty.call(body, 'analysisStatus')
  ) {
    throw new AppError(
      400,
      'sentiment and analysisStatus cannot be supplied by the client.'
    );
  }

  if (!product) {
    throw new AppError(400, 'Selected product was not found.');
  }

  const category = typeof body.category === 'string' ? body.category.trim() : '';
  if (!CATEGORIES.includes(category)) {
    throw new AppError(
      400,
      `Category must be one of: ${CATEGORIES.join(', ')}.`
    );
  }

  if (typeof body.message !== 'string') {
    throw new AppError(400, 'Feedback message is required.');
  }
  const message = body.message.trim();
  if (message.length < 10 || message.length > 2000) {
    throw new AppError(
      400,
      'Feedback message must be between 10 and 2000 characters after trimming.'
    );
  }

  const model = normalizeOptionalString(body.model, 'Model', 120);
  if (model && !product.models.includes(model)) {
    throw new AppError(
      400,
      `Selected model "${model}" does not belong to product "${product.name}".`
    );
  }

  const rating = validateOptionalRating(body.rating);

  const feedbackType = normalizeOptionalString(
    body.feedbackType,
    'Feedback type',
    50
  );
  if (feedbackType && !FEEDBACK_TYPES.includes(feedbackType)) {
    throw new AppError(
      400,
      `Feedback type must be one of: ${FEEDBACK_TYPES.join(', ')}.`
    );
  }

  const isComplaint = feedbackType === 'Complaint';

  const resolutionStatus = isComplaint
    ? normalizeOptionalString(body.resolutionStatus, 'Resolution status', 30)
    : null;

  if (
    resolutionStatus &&
    !RESOLUTION_STATUSES.includes(resolutionStatus)
  ) {
    throw new AppError(
      400,
      `Resolution status must be one of: ${RESOLUTION_STATUSES.join(', ')}.`
    );
  }

  return {
    product: product._id,
    model,
    category,
    message,
    rating,
    feedbackType,
    usageDuration: normalizeOptionalString(
      body.usageDuration,
      'Usage duration',
      150
    ),
    softwareVersion: normalizeOptionalString(
      body.softwareVersion,
      'Software or firmware version',
      150
    ),
    usageContext: normalizeOptionalString(
      body.usageContext,
      'Usage context',
      300
    ),
    issueFrequency: isComplaint
      ? normalizeOptionalString(body.issueFrequency, 'Issue frequency', 150)
      : null,
    issueStarted: isComplaint
      ? normalizeOptionalString(body.issueStarted, 'When the issue started', 150)
      : null,
    usageImpact: isComplaint
      ? normalizeOptionalString(body.usageImpact, 'Impact on usage', 300)
      : null,
    troubleshootingTried: isComplaint
      ? normalizeOptionalString(
          body.troubleshootingTried,
          'Troubleshooting tried',
          500
        )
      : null,
    resolutionStatus,
    suggestedImprovement: normalizeOptionalString(
      body.suggestedImprovement,
      'Suggested improvement',
      1000
    ),
    sentiment: null,
    analysisStatus: 'pending',
  };
}

function validateFeedbackFilters(rawFilters = {}) {
  const query = {};
  const productId =
    typeof rawFilters.productId === 'string'
      ? rawFilters.productId.trim()
      : '';
  const category =
    typeof rawFilters.category === 'string' ? rawFilters.category.trim() : '';

  if (productId) {
    validateObjectId(productId, 'productId');
    query.product = productId;
  }

  if (category) {
    if (!CATEGORIES.includes(category)) {
      throw new AppError(
        400,
        `Category filter must be one of: ${CATEGORIES.join(', ')}.`
      );
    }
    query.category = category;
  }

  return query;
}

function validateUpdateFeedbackPayload(body, product) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'Request body must be a JSON object.');
  }

  const allowedKeys = new Set(['category', 'model']);
  const providedKeys = Object.keys(body);
  if (providedKeys.length === 0) {
    throw new AppError(
      400,
      'Provide category and/or model to update feedback.'
    );
  }

  const disallowedKeys = providedKeys.filter((k) => !allowedKeys.has(k));
  if (disallowedKeys.length > 0) {
    throw new AppError(
      400,
      `Only category and model can be updated. Unsupported fields: ${disallowedKeys.join(', ')}.`
    );
  }

  const updates = {};

  if (Object.prototype.hasOwnProperty.call(body, 'category')) {
    const category =
      typeof body.category === 'string' ? body.category.trim() : '';
    if (!CATEGORIES.includes(category)) {
      throw new AppError(
        400,
        `Category must be one of: ${CATEGORIES.join(', ')}.`
      );
    }
    updates.category = category;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'model')) {
    const model = normalizeOptionalString(body.model, 'Model', 120);
    if (model && (!product || !product.models.includes(model))) {
      throw new AppError(
        400,
        `Selected model "${model}" does not belong to product "${product?.name || 'unknown'}".`
      );
    }
    updates.model = model;
  }

  return updates;
}

module.exports = {
  validateObjectId,
  validateCreateFeedbackPayload,
  validateFeedbackFilters,
  validateUpdateFeedbackPayload,
};
