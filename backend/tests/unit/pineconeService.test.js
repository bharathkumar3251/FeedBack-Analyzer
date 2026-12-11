const mongoose = require('mongoose');
const pineconeConfig = require('../../src/config/pinecone');
const pineconeService = require('../../src/services/pineconeService');
const analysisWorker = require('../../src/services/analysisWorker');
const aiService = require('../../src/services/aiService');
const Feedback = require('../../src/modules/feedback/feedback.model');
const db = require('../../src/config/db');

describe('pineconeService, vector sync, and RAG response validation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.PINECONE_API_KEY = 'pcsk_test_dummy_key';
    process.env.PINECONE_INDEX = 'feedback-analyzer';
    process.env.PINECONE_NAMESPACE = 'apple-feedback';
    process.env.PINECONE_SYNC_RETRY_DELAY_MS = '60000';
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  test('buildPineconeDocument maps feedback into schema chunk_text, title, and filterable metadata', () => {
    const feedbackId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const productId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439022');

    const doc = pineconeService.buildPineconeDocument({
      _id: feedbackId,
      product: { _id: productId, name: 'iPhone' },
      model: 'iPhone 16 Pro',
      category: 'Battery',
      feedbackType: 'Complaint',
      rating: 2,
      message: 'Device overheats while fast charging.',
    });

    expect(doc._id).toBe(feedbackId.toString());
    expect(doc.title).toBe('iPhone - iPhone 16 Pro - Battery');
    expect(doc.chunk_text).toContain('Product: iPhone');
    expect(doc.chunk_text).toContain('Model: iPhone 16 Pro');
    expect(doc.chunk_text).toContain('Category: Battery');
    expect(doc.chunk_text).toContain('Device overheats while fast charging.');
    expect(doc.productId).toBe(productId.toString());
    expect(doc.category).toBe('Battery');
  });

  test('searchRelevantFeedback calls documents.search with integrated embed clause and filters', async () => {
    const mockSearch = jest.fn().mockResolvedValue({
      matches: [
        { _id: 'id-1', _score: 0.91 },
        { _id: 'id-1', _score: 0.91 },
        { _id: 'id-2', _score: 0.72 },
      ],
    });
    jest.spyOn(pineconeConfig, 'getPineconeNamespaceIndex').mockReturnValue({
      documents: { search: mockSearch },
    });

    const result = await pineconeService.searchRelevantFeedback({
      question: 'Which iPhone reviews mention overheating?',
      filter: { product: 'prod-123', category: 'Battery' },
      topK: 5,
    });

    expect(mockSearch).toHaveBeenCalledWith({
      scoreBy: [
        {
          type: 'embed',
          field: 'chunk_text',
          query: 'Which iPhone reviews mention overheating?',
        },
      ],
      topK: 5,
      filter: {
        productId: { $eq: 'prod-123' },
        category: { $eq: 'Battery' },
      },
      includeFields: ['title', 'productId', 'category'],
    });
    expect(result.matches).toEqual([
      { id: 'id-1', score: 0.91 },
      { id: 'id-2', score: 0.72 },
    ]);
  });

  test('syncFeedbackToPinecone marks synced on success and schedules retry on failure', async () => {
    jest.spyOn(db, 'isDatabaseConnected').mockReturnValue(true);

    const mockDoc = {
      _id: '507f1f77bcf86cd799439011',
      product: { _id: '507f1f77bcf86cd799439022', name: 'iPhone' },
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'Gets warm during gaming.',
      vectorSyncStatus: 'pending',
      vectorSyncAttempts: 0,
      save: jest.fn().mockResolvedValue(true),
    };

    jest.spyOn(Feedback, 'findById').mockReturnValue({
      populate: jest.fn().mockResolvedValue(mockDoc),
    });

    const mockUpsert = jest.fn().mockResolvedValue({ upsertedCount: 1 });
    jest.spyOn(pineconeConfig, 'getPineconeNamespaceIndex').mockReturnValue({
      documents: { upsert: mockUpsert },
    });

    const synced = await analysisWorker.syncFeedbackToPinecone(mockDoc._id);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(synced.vectorSyncStatus).toBe('synced');
    expect(synced.vectorNextRetryAt).toBeNull();

    // Now test failure -> retry scheduled
    mockUpsert.mockRejectedValueOnce(new Error('Pinecone 503 pcsk_secret123'));
    const before = Date.now();
    const failed = await analysisWorker.syncFeedbackToPinecone(mockDoc._id);
    expect(failed.vectorSyncStatus).toBe('failed');
    expect(failed.vectorSyncAttempts).toBe(2);
    expect(failed.vectorNextRetryAt.getTime()).toBeGreaterThanOrEqual(
      before + 115000
    );
    expect(failed.vectorLastSyncError).not.toContain('pcsk_secret123');
  });

  test('validateAskAnswerResponse strips invalid citations and uses original MongoDB messages', () => {
    const id1 = '507f1f77bcf86cd799439011';
    const retrieved = [
      {
        _id: id1,
        product: { name: 'iPhone' },
        model: 'iPhone 16 Pro',
        category: 'Battery',
        message: 'Original MongoDB message about overheating.',
      },
    ];

    const partial = aiService.validateAskAnswerResponse(
      {
        answer: 'One iPhone 16 Pro review mentions overheating.',
        citedIds: [id1, 'invented-id-999'],
      },
      retrieved
    );

    expect(partial.answer).toBe('One iPhone 16 Pro review mentions overheating.');
    expect(partial.sources).toEqual([
      {
        id: id1,
        product: 'iPhone',
        model: 'iPhone 16 Pro',
        category: 'Battery',
        message: 'Original MongoDB message about overheating.',
      },
    ]);

    const onlyInvalid = aiService.validateAskAnswerResponse(
      {
        answer: 'Fabricated answer.',
        citedIds: ['invented-id-999'],
      },
      retrieved
    );

    expect(onlyInvalid.sources).toEqual([]);
    expect(onlyInvalid.answer).toMatch(/verifiable supporting evidence/i);
  });
});
