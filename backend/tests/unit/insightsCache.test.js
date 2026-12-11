const mongoose = require('mongoose');
const redisConfig = require('../../src/config/redis');
const insightsCacheService = require('../../src/services/insightsCacheService');

describe('insightsCacheService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('buildSummaryCacheKey is deterministic regardless of review order', () => {
    const idA = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const idB = new mongoose.Types.ObjectId('507f1f77bcf86cd799439012');

    const reviewA = {
      _id: idA,
      product: { name: 'iPhone' },
      model: 'iPhone 16 Pro',
      category: 'Battery',
      feedbackType: 'Complaint',
      rating: 2,
      sentiment: 'negative',
      message: 'Battery drains fast overnight.',
    };
    const reviewB = {
      _id: idB,
      product: { name: 'iPhone' },
      model: 'iPhone 15',
      category: 'Battery',
      feedbackType: 'Suggestion',
      rating: 4,
      sentiment: 'neutral',
      message: 'Add a toggle for background refresh.',
    };

    const key1 = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [reviewA, reviewB],
    });
    const key2 = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [reviewB, reviewA],
    });

    expect(key1).toBe(key2);
  });

  test('buildSummaryCacheKey changes when filter, model, or any review field sent to Gemini changes', () => {
    const idA = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const baseReview = {
      _id: idA,
      product: { name: 'iPhone' },
      model: 'iPhone 16 Pro',
      category: 'Battery',
      feedbackType: 'Complaint',
      rating: 2,
      sentiment: 'negative',
      message: 'Battery drains fast overnight.',
    };

    const baseKey = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [baseReview],
    });

    const diffFilterKey = insightsCacheService.buildSummaryCacheKey({
      filter: { category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [baseReview],
    });
    const diffModelKey = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-pro',
      reviews: [baseReview],
    });
    const diffReviewCategoryKey = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [{ ...baseReview, category: 'Quality' }],
    });
    const diffReviewMessageKey = insightsCacheService.buildSummaryCacheKey({
      filter: { product: idA.toString(), category: 'Battery' },
      model: 'gemini-2.5-flash',
      reviews: [{ ...baseReview, message: 'Updated feedback text here.' }],
    });

    expect(diffFilterKey).not.toBe(baseKey);
    expect(diffModelKey).not.toBe(baseKey);
    expect(diffReviewCategoryKey).not.toBe(baseKey);
    expect(diffReviewMessageKey).not.toBe(baseKey);
  });

  test('getCachedSummary and setCachedSummary handle hit, miss, TTL, and unavailable Redis', async () => {
    const store = new Map();
    const fakeClient = {
      get: jest.fn(async (key) => store.get(key) || null),
      set: jest.fn(async (key, val) => {
        store.set(key, val);
        return 'OK';
      }),
    };

    jest.spyOn(redisConfig, 'getRedisClient').mockResolvedValue(fakeClient);

    const miss = await insightsCacheService.getCachedSummary('k1');
    expect(miss).toEqual({ status: 'miss', data: null });

    const payload = {
      totalAnalyzed: 1,
      summary: 'Battery drain reported.',
      recurringIssues: [
        {
          title: 'Idle drain',
          description: 'Overnight drop.',
          reviewIds: ['507f1f77bcf86cd799439011'],
        },
      ],
    };

    const stored = await insightsCacheService.setCachedSummary('k1', payload);
    expect(stored).toBe(true);
    expect(fakeClient.set).toHaveBeenCalledWith(
      'k1',
      JSON.stringify(payload),
      { expiration: { type: 'EX', value: 600 } }
    );

    const hit = await insightsCacheService.getCachedSummary('k1');
    expect(hit).toEqual({ status: 'hit', data: payload });

    jest.spyOn(redisConfig, 'getRedisClient').mockResolvedValue(null);
    const bypass = await insightsCacheService.getCachedSummary('k1');
    expect(bypass).toEqual({ status: 'bypass', data: null });
    expect(await insightsCacheService.setCachedSummary('k1', payload)).toBe(
      false
    );
  });

  test('sanitizeRedisError strips credentials from Redis URLs', () => {
    const sanitized = redisConfig.sanitizeRedisError(
      new Error('Failed connecting to rediss://default:supersecret@host:6379')
    );
    expect(sanitized).not.toContain('supersecret');
    expect(sanitized).toContain('redis://[redacted]@host:6379');
  });
});
