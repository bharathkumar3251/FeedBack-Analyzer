const mongoose = require('mongoose');
const Feedback = require('../feedback/feedback.model');
const {
  validateFeedbackFilters,
} = require('../feedback/feedback.validation');
const aiService = require('../../services/aiService');
const insightsCacheService = require('../../services/insightsCacheService');
const pineconeService = require('../../services/pineconeService');
const { AppError, asyncHandler } = require('../../utils/errors');

const MAX_QUESTION_LENGTH = 500;

function validateQuestion(rawQuestion) {
  if (typeof rawQuestion !== 'string') {
    throw new AppError(400, 'Question is required.');
  }
  const trimmed = rawQuestion.trim();
  if (!trimmed) {
    throw new AppError(400, 'Question cannot be blank.');
  }
  if (trimmed.length > MAX_QUESTION_LENGTH) {
    throw new AppError(
      400,
      `Question must be at most ${MAX_QUESTION_LENGTH} characters.`
    );
  }
  return trimmed;
}

const summarizeInsights = asyncHandler(async (req, res) => {
  const rawFilters = {
    productId: req.body?.productId ?? req.query?.productId,
    category: req.body?.category ?? req.query?.category,
  };
  const filter = validateFeedbackFilters(rawFilters);

  const matchingReviews = await Feedback.find(filter)
    .populate('product', 'name')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  if (matchingReviews.length === 0) {
    res.set('X-Cache', 'BYPASS');
    return res.status(200).json({
      totalAnalyzed: 0,
      summary: '',
      recurringIssues: [],
      message: 'No feedback matches the selected filters.',
    });
  }

  const { model } = aiService.getAiConfig();
  const cacheKey = insightsCacheService.buildSummaryCacheKey({
    filter,
    model,
    reviews: matchingReviews,
  });

  const cacheLookup = await insightsCacheService.getCachedSummary(cacheKey);
  if (cacheLookup.status === 'hit') {
    res.set('X-Cache', 'HIT');
    return res.status(200).json(cacheLookup.data);
  }

  const result = await aiService.summarizeFeedback(matchingReviews);

  if (cacheLookup.status === 'miss') {
    const stored = await insightsCacheService.setCachedSummary(
      cacheKey,
      result
    );
    res.set('X-Cache', stored ? 'MISS' : 'BYPASS');
  } else {
    res.set('X-Cache', 'BYPASS');
  }

  return res.status(200).json(result);
});

const askInsights = asyncHandler(async (req, res) => {
  const question = validateQuestion(req.body?.question);
  const filter = validateFeedbackFilters({
    productId: req.body?.productId,
    category: req.body?.category,
  });

  const { matches } = await pineconeService.searchRelevantFeedback({
    question,
    filter,
  });

  if (matches.length === 0) {
    return res.status(200).json({
      answer: 'Not enough relevant feedback was found to answer this question.',
      sources: [],
    });
  }

  const validIds = matches
    .map((m) => m.id)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));

  if (validIds.length === 0) {
    return res.status(200).json({
      answer: 'Not enough relevant feedback was found to answer this question.',
      sources: [],
    });
  }

  const dbReviews = await Feedback.find({
    _id: { $in: validIds },
    ...filter,
  })
    .populate('product', 'name')
    .lean();

  const reviewById = new Map(dbReviews.map((r) => [String(r._id), r]));
  const orderedReviews = validIds
    .map((id) => reviewById.get(id))
    .filter(Boolean);

  if (orderedReviews.length === 0) {
    return res.status(200).json({
      answer: 'Not enough relevant feedback was found to answer this question.',
      sources: [],
    });
  }

  const result = await aiService.answerFeedbackQuestion({
    question,
    reviews: orderedReviews,
  });

  return res.status(200).json(result);
});

module.exports = {
  MAX_QUESTION_LENGTH,
  validateQuestion,
  summarizeInsights,
  askInsights,
};
