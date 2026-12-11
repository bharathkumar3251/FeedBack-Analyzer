const crypto = require('crypto');
const redisConfig = require('../config/redis');
const aiService = require('./aiService');

const SUMMARY_CACHE_TTL_SECONDS = 600;

function buildSummaryCacheKey({ filter = {}, model, reviews = [] }) {
  const normalizedProductId = filter.product ? String(filter.product) : 'all';
  const normalizedCategory = filter.category ? String(filter.category) : 'all';
  const normalizedModel =
    typeof model === 'string' && model.trim()
      ? model.trim()
      : aiService.getAiConfig().model;

  const canonicalReviews = aiService
    .buildSummaryReviewRecords(reviews)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const reviewsHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalReviews))
    .digest('hex');

  return `insights:summary:v1:product=${normalizedProductId}:category=${normalizedCategory}:model=${encodeURIComponent(
    normalizedModel
  )}:reviews=${reviewsHash}`;
}

async function getCachedSummary(cacheKey) {
  let client;
  try {
    client = await redisConfig.getRedisClient();
  } catch {
    return { status: 'bypass', data: null };
  }

  if (!client) {
    return { status: 'bypass', data: null };
  }

  try {
    const raw = await client.get(cacheKey);
    if (!raw) {
      return { status: 'miss', data: null };
    }

    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.summary === 'string' &&
      Array.isArray(parsed.recurringIssues)
    ) {
      return { status: 'hit', data: parsed };
    }

    return { status: 'miss', data: null };
  } catch (error) {
    console.warn(
      'Redis cache read failed, bypassing cache:',
      redisConfig.sanitizeRedisError(error)
    );
    return { status: 'bypass', data: null };
  }
}

async function setCachedSummary(cacheKey, summaryPayload) {
  let client;
  try {
    client = await redisConfig.getRedisClient();
  } catch {
    return false;
  }

  if (!client) {
    return false;
  }

  try {
    await client.set(cacheKey, JSON.stringify(summaryPayload), {
      expiration: { type: 'EX', value: SUMMARY_CACHE_TTL_SECONDS },
    });
    return true;
  } catch (error) {
    console.warn(
      'Redis cache write failed:',
      redisConfig.sanitizeRedisError(error)
    );
    return false;
  }
}

module.exports = {
  SUMMARY_CACHE_TTL_SECONDS,
  buildSummaryCacheKey,
  getCachedSummary,
  setCachedSummary,
};
