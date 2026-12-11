const mockGenerateContent = jest.fn();
const mockGoogleGenAI = jest.fn().mockImplementation(() => ({
  models: {
    generateContent: mockGenerateContent,
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: mockGoogleGenAI,
}));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'integration-test-secret-do-not-use-in-prod';
process.env.JWT_EXPIRES_IN = '1h';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';

const app = require('../../src/app');
const db = require('../../src/config/db');
const redisConfig = require('../../src/config/redis');
const pineconeConfig = require('../../src/config/pinecone');
const Admin = require('../../src/modules/auth/admin.model');
const Product = require('../../src/modules/products/product.model');
const Feedback = require('../../src/modules/feedback/feedback.model');

describe('API integration tests (Supertest)', () => {
  const iphoneId = new mongoose.Types.ObjectId();
  const macbookId = new mongoose.Types.ObjectId();
  const airpodsId = new mongoose.Types.ObjectId();

  const mockProducts = [
    {
      _id: iphoneId,
      name: 'iPhone',
      models: ['iPhone 16 Pro', 'iPhone 15'],
    },
    {
      _id: macbookId,
      name: 'MacBook',
      models: ['MacBook Pro 14" (M4)', 'MacBook Air 13" (M3)'],
    },
    {
      _id: airpodsId,
      name: 'AirPods',
      models: ['AirPods Pro (2nd gen)', 'AirPods 4'],
    },
  ];

  let feedbackStore = [];
  let redisStore;
  let fakeRedisClient;
  let fakePineconeDocs;
  let adminUser;
  const originalAiApiKey = process.env.AI_API_KEY;
  const originalAiModel = process.env.AI_MODEL;
  const originalPineconeKey = process.env.PINECONE_API_KEY;
  const originalPineconeIndex = process.env.PINECONE_INDEX;

  function makeQueryChain(resolveFn) {
    const chain = {
      _populated: false,
      _sort: null,
      _limit: null,
      populate() {
        this._populated = true;
        return this;
      },
      sort(sortObj) {
        this._sort = sortObj;
        return this;
      },
      limit(n) {
        this._limit = n;
        return this;
      },
      lean() {
        return Promise.resolve(resolveFn(this));
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(resolveFn(this)).then(onFulfilled, onRejected);
      },
    };
    return chain;
  }

  function hydrateFeedback(doc) {
    const prod = mockProducts.find(
      (p) => p._id.toString() === doc.product.toString()
    );
    return {
      ...doc,
      product: prod
        ? { _id: prod._id, name: prod.name, models: prod.models }
        : doc.product,
    };
  }

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash('TestAdminPass123!', 10);
    adminUser = {
      _id: new mongoose.Types.ObjectId(),
      email: 'admin@applefeedback.test',
      passwordHash,
    };
  });

  beforeEach(() => {
    feedbackStore = [];
    redisStore = new Map();
    fakeRedisClient = {
      get: jest.fn(async (key) => redisStore.get(key) || null),
      set: jest.fn(async (key, val) => {
        redisStore.set(key, val);
        return 'OK';
      }),
    };

    process.env.AI_API_KEY = '';
    process.env.AI_MODEL = 'gemini-2.5-flash';
    process.env.PINECONE_API_KEY = '';
    process.env.PINECONE_INDEX = 'feedback-analyzer';
    mockGenerateContent.mockReset();
    mockGoogleGenAI.mockClear();

    fakePineconeDocs = {
      upsert: jest.fn(async ({ documents }) => ({
        upsertedCount: documents.length,
      })),
      search: jest.fn(async () => ({ matches: [] })),
      delete: jest.fn(async () => ({})),
    };

    jest.spyOn(db, 'isDatabaseConnected').mockReturnValue(true);
    jest.spyOn(redisConfig, 'getRedisClient').mockResolvedValue(fakeRedisClient);
    jest.spyOn(pineconeConfig, 'getPineconeNamespaceIndex').mockImplementation(() => {
      if (!process.env.PINECONE_API_KEY) return null;
      return { documents: fakePineconeDocs };
    });

    jest.spyOn(Admin, 'findOne').mockImplementation(async (query) => {
      if (query?.email === adminUser.email) {
        return adminUser;
      }
      return null;
    });

    jest.spyOn(Product, 'find').mockImplementation(() =>
      makeQueryChain(() => mockProducts.map((p) => ({ ...p })))
    );

    jest.spyOn(Product, 'findById').mockImplementation(async (id) => {
      return mockProducts.find((p) => p._id.toString() === String(id)) || null;
    });

    jest.spyOn(Feedback, 'create').mockImplementation(async (payload) => {
      const record = {
        _id: new mongoose.Types.ObjectId(),
        ...payload,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      feedbackStore.push(record);

      return {
        ...record,
        async populate() {
          const hydrated = hydrateFeedback(record);
          Object.assign(this, hydrated);
          return this;
        },
      };
    });

    jest.spyOn(Feedback, 'find').mockImplementation((filter = {}) =>
      makeQueryChain((chain) => {
        let results = feedbackStore.filter((item) => {
          if (filter._id && Array.isArray(filter._id.$in)) {
            const allowed = new Set(filter._id.$in.map(String));
            if (!allowed.has(item._id.toString())) {
              return false;
            }
          }
          if (
            filter.product &&
            item.product.toString() !== filter.product.toString()
          ) {
            return false;
          }
          if (filter.category && item.category !== filter.category) {
            return false;
          }
          return true;
        });

        if (chain._sort?.createdAt === -1) {
          results = [...results].sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
          );
        }
        if (typeof chain._limit === 'number') {
          results = results.slice(0, chain._limit);
        }
        if (chain._populated) {
          results = results.map(hydrateFeedback);
        }
        return results;
      })
    );

    jest.spyOn(Feedback, 'findById').mockImplementation(async (id) => {
      const found = feedbackStore.find((f) => f._id.toString() === String(id));
      if (!found) return null;

      return {
        ...found,
        async save() {
          const idx = feedbackStore.findIndex(
            (f) => f._id.toString() === found._id.toString()
          );
          feedbackStore[idx] = {
            ...feedbackStore[idx],
            category: this.category,
            model: this.model,
            updatedAt: new Date(),
          };
          Object.assign(this, feedbackStore[idx]);
          return this;
        },
        async populate() {
          Object.assign(this, hydrateFeedback(this));
          return this;
        },
      };
    });

    jest
      .spyOn(Feedback, 'findByIdAndDelete')
      .mockImplementation(async (id) => {
        const idx = feedbackStore.findIndex(
          (f) => f._id.toString() === String(id)
        );
        if (idx === -1) return null;
        const [removed] = feedbackStore.splice(idx, 1);
        return removed;
      });
  });

  afterEach(() => {
    process.env.AI_API_KEY = originalAiApiKey;
    process.env.AI_MODEL = originalAiModel;
    process.env.PINECONE_API_KEY = originalPineconeKey;
    process.env.PINECONE_INDEX = originalPineconeIndex;
    jest.restoreAllMocks();
  });

  async function loginAsAdmin() {
    const res = await request(app).post('/api/auth/login').send({
      email: 'admin@applefeedback.test',
      password: 'TestAdminPass123!',
    });
    expect(res.status).toBe(200);
    return res.body.token;
  }

  test('GET /api/health returns service status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  test('GET /api/products returns seeded products and returns 503 when DB is unavailable', async () => {
    const okRes = await request(app).get('/api/products');
    expect(okRes.status).toBe(200);
    expect(okRes.body.products).toHaveLength(3);
    expect(okRes.body.products.map((p) => p.name)).toEqual([
      'iPhone',
      'MacBook',
      'AirPods',
    ]);

    jest.spyOn(db, 'isDatabaseConnected').mockReturnValue(false);
    const downRes = await request(app).get('/api/products');
    expect(downRes.status).toBe(503);
  });

  test('POST /api/feedback validates inputs, rejects client sentiment, and creates pending record', async () => {
    const badLengthRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      category: 'Battery',
      message: 'too short',
    });
    expect(badLengthRes.status).toBe(400);

    const badModelRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'AirPods 4',
      category: 'Battery',
      message: 'Testing invalid model for iPhone.',
    });
    expect(badModelRes.status).toBe(400);

    const spoofSentimentRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      category: 'Battery',
      message: 'Attempting to supply sentiment from browser.',
      sentiment: 'positive',
    });
    expect(spoofSentimentRes.status).toBe(400);

    const okRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'Battery health is great after two weeks of daily use.',
      rating: 5,
      feedbackType: 'Appreciation',
    });

    expect(okRes.status).toBe(201);
    expect(okRes.body.message).toBe('Thanks! Your feedback has been submitted.');
    expect(okRes.body.feedback.sentiment).toBeNull();
    expect(okRes.body.feedback.analysisStatus).toBe('pending');
  });

  test('POST /api/auth/login rejects bad credentials and issues JWT on valid credentials', async () => {
    const badRes = await request(app).post('/api/auth/login').send({
      email: 'admin@applefeedback.test',
      password: 'wrong-password',
    });
    expect(badRes.status).toBe(401);

    const goodRes = await request(app).post('/api/auth/login').send({
      email: ' ADMIN@applefeedback.test ',
      password: 'TestAdminPass123!',
    });
    expect(goodRes.status).toBe(200);
    expect(typeof goodRes.body.token).toBe('string');
    expect(goodRes.body.admin.email).toBe('admin@applefeedback.test');
  });

  test('protected endpoints reject missing or invalid authorization', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();

    expect((await request(app).get('/api/feedback')).status).toBe(401);
    expect(
      (
        await request(app)
          .patch(`/api/feedback/${fakeId}`)
          .send({ category: 'Other' })
      ).status
    ).toBe(401);
    expect((await request(app).delete(`/api/feedback/${fakeId}`)).status).toBe(
      401
    );
    expect(
      (await request(app).post('/api/insights/summary').send({})).status
    ).toBe(401);

    const badTokenRes = await request(app)
      .get('/api/feedback')
      .set('Authorization', 'Bearer not-a-valid-jwt');
    expect(badTokenRes.status).toBe(401);
  });

  test('admin can filter, update, and delete feedback', async () => {
    await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'iPhone battery drains fast while idle overnight.',
    });
    await request(app).post('/api/feedback').send({
      productId: macbookId.toString(),
      model: 'MacBook Pro 14" (M4)',
      category: 'Performance',
      message: 'MacBook compile speeds are noticeably faster now.',
    });

    const token = await loginAsAdmin();

    const byProduct = await request(app)
      .get(`/api/feedback?productId=${iphoneId.toString()}`)
      .set('Authorization', `Bearer ${token}`);
    expect(byProduct.status).toBe(200);
    expect(byProduct.body.total).toBe(1);

    const byCategory = await request(app)
      .get('/api/feedback?category=Performance')
      .set('Authorization', `Bearer ${token}`);
    expect(byCategory.status).toBe(200);
    expect(byCategory.body.total).toBe(1);

    const combined = await request(app)
      .get(
        `/api/feedback?productId=${iphoneId.toString()}&category=Performance`
      )
      .set('Authorization', `Bearer ${token}`);
    expect(combined.status).toBe(200);
    expect(combined.body.total).toBe(0);

    const targetId = byProduct.body.feedback[0]._id;

    const badPatch = await request(app)
      .patch(`/api/feedback/${targetId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ model: 'MacBook Air 13" (M3)' });
    expect(badPatch.status).toBe(400);

    const goodPatch = await request(app)
      .patch(`/api/feedback/${targetId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Quality', model: 'iPhone 15' });
    expect(goodPatch.status).toBe(200);
    expect(goodPatch.body.feedback.category).toBe('Quality');
    expect(goodPatch.body.feedback.model).toBe('iPhone 15');

    const delRes = await request(app)
      .delete(`/api/feedback/${targetId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);

    const delMissingRes = await request(app)
      .delete(`/api/feedback/${targetId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delMissingRes.status).toBe(404);
  });

  test('POST /api/insights/summary caches miss -> hit with 600s TTL and invalidates when feedback changes', async () => {
    const token = await loginAsAdmin();

    // 0 matches -> 200 empty with BYPASS and no Gemini/Redis call
    const emptyRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers['x-cache']).toBe('BYPASS');
    expect(emptyRes.body.totalAnalyzed).toBe(0);
    expect(emptyRes.body.recurringIssues).toEqual([]);
    expect(mockGenerateContent).not.toHaveBeenCalled();

    // Create a matching feedback entry
    const createdRes = await request(app).post('/api/feedback').send({
      productId: airpodsId.toString(),
      model: 'AirPods Pro (2nd gen)',
      category: 'Connectivity',
      message: 'Left earbud drops connection when switching devices.',
    });
    const firstId = createdRes.body.feedback._id;

    // Without AI key -> 503 and error is never cached
    const noAiRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(noAiRes.status).toBe(503);
    expect(noAiRes.body.message).toMatch(/not configured/i);
    expect(fakeRedisClient.set).not.toHaveBeenCalled();

    // Configure AI and mock Gemini response
    process.env.AI_API_KEY = 'test-gemini-key';
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Users report intermittent AirPods switching drops.',
        recurringIssues: [
          {
            title: 'Device switching dropout',
            description: 'Left earbud drops audio during handoff.',
            reviewIds: [firstId, 'hallucinated-id'],
          },
        ],
      }),
    });

    // Request 1 -> MISS, calls Gemini once, writes to Redis with EX 600
    const firstSummaryRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(firstSummaryRes.status).toBe(200);
    expect(firstSummaryRes.headers['x-cache']).toBe('MISS');
    expect(firstSummaryRes.body.totalAnalyzed).toBe(1);
    expect(firstSummaryRes.body.recurringIssues[0].reviewIds).toEqual([
      firstId,
    ]);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(fakeRedisClient.set).toHaveBeenCalledWith(
      expect.stringContaining('insights:summary:v1:'),
      expect.any(String),
      { expiration: { type: 'EX', value: 600 } }
    );

    // Request 2 (identical) -> HIT, does NOT call Gemini again
    const secondSummaryRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(secondSummaryRes.status).toBe(200);
    expect(secondSummaryRes.headers['x-cache']).toBe('HIT');
    expect(secondSummaryRes.body).toEqual(firstSummaryRes.body);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // Add new matching feedback -> next summary is MISS and calls Gemini again
    const secondCreated = await request(app).post('/api/feedback').send({
      productId: airpodsId.toString(),
      model: 'AirPods 4',
      category: 'Connectivity',
      message: 'Audio stutters outdoors near busy intersections.',
    });
    const secondId = secondCreated.body.feedback._id;

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Two connectivity complaints covering handoff and interference.',
        recurringIssues: [
          {
            title: 'Bluetooth instability',
            description: 'Dropouts during handoff and outdoor interference.',
            reviewIds: [firstId, secondId],
          },
        ],
      }),
    });

    const afterAddRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(afterAddRes.status).toBe(200);
    expect(afterAddRes.headers['x-cache']).toBe('MISS');
    expect(afterAddRes.body.totalAnalyzed).toBe(2);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);

    // Edit matching feedback's model -> hash changes -> next summary is MISS and calls Gemini again
    await request(app)
      .patch(`/api/feedback/${firstId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity', model: 'AirPods 4' });

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Updated connectivity summary after editing model.',
        recurringIssues: [
          {
            title: 'Device switching dropout',
            description: 'Left earbud drops audio during handoff.',
            reviewIds: [firstId],
          },
        ],
      }),
    });

    const afterEditRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(afterEditRes.status).toBe(200);
    expect(afterEditRes.headers['x-cache']).toBe('MISS');
    expect(afterEditRes.body.totalAnalyzed).toBe(2);
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);

    // Delete feedback -> remaining review set changes -> MISS, then deleting second -> 0 matches -> BYPASS
    await request(app)
      .delete(`/api/feedback/${firstId}`)
      .set('Authorization', `Bearer ${token}`);

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Single remaining connectivity report.',
        recurringIssues: [
          {
            title: 'Outdoor interference',
            description: 'Audio stutters outdoors.',
            reviewIds: [secondId],
          },
        ],
      }),
    });

    const afterDeleteOneRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(afterDeleteOneRes.status).toBe(200);
    expect(afterDeleteOneRes.headers['x-cache']).toBe('MISS');
    expect(afterDeleteOneRes.body.totalAnalyzed).toBe(1);
    expect(mockGenerateContent).toHaveBeenCalledTimes(4);

    await request(app)
      .delete(`/api/feedback/${secondId}`)
      .set('Authorization', `Bearer ${token}`);

    const afterDeleteAllRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'Connectivity' });
    expect(afterDeleteAllRes.status).toBe(200);
    expect(afterDeleteAllRes.headers['x-cache']).toBe('BYPASS');
    expect(afterDeleteAllRes.body.totalAnalyzed).toBe(0);
    expect(mockGenerateContent).toHaveBeenCalledTimes(4);
  });

  test('POST /api/insights/summary falls back cleanly when Redis is unavailable and never caches Gemini failures', async () => {
    const token = await loginAsAdmin();
    process.env.AI_API_KEY = 'test-gemini-key';

    // Simulate Redis unavailable
    jest.spyOn(redisConfig, 'getRedisClient').mockResolvedValue(null);

    // Feedback submission must still work when Redis is down
    const submitRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'Battery gets warm and drains quickly during video calls.',
    });
    expect(submitRes.status).toBe(201);
    const createdId = submitRes.body.feedback._id;

    // Insights summary falls back to Gemini with X-Cache: BYPASS
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Users notice battery drain during video calls.',
        recurringIssues: [
          {
            title: 'Video call drain',
            description: 'High drain and warmth during calls.',
            reviewIds: [createdId],
          },
        ],
      }),
    });

    const bypassRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: iphoneId.toString(), category: 'Battery' });
    expect(bypassRes.status).toBe(200);
    expect(bypassRes.headers['x-cache']).toBe('BYPASS');
    expect(bypassRes.body.totalAnalyzed).toBe(1);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // Now bring Redis back online and simulate Gemini failure -> 503 and NOT cached
    jest.spyOn(redisConfig, 'getRedisClient').mockResolvedValue(fakeRedisClient);
    mockGenerateContent.mockRejectedValueOnce(new Error('Gemini rate limit'));

    const failRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: iphoneId.toString(), category: 'Battery' });
    expect(failRes.status).toBe(503);
    expect(fakeRedisClient.set).not.toHaveBeenCalled();

    // Subsequent request after Gemini recovers still misses cache and succeeds
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Recovered summary for battery drain.',
        recurringIssues: [
          {
            title: 'Video call drain',
            description: 'High drain and warmth during calls.',
            reviewIds: [createdId],
          },
        ],
      }),
    });

    const recoverRes = await request(app)
      .post('/api/insights/summary')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: iphoneId.toString(), category: 'Battery' });
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.headers['x-cache']).toBe('MISS');
    expect(recoverRes.body.summary).toBe('Recovered summary for battery drain.');
  });

  test('POST /api/insights/ask enforces auth and validates question/filters', async () => {
    expect(
      (
        await request(app)
          .post('/api/insights/ask')
          .send({ question: 'Which iPhone reviews mention overheating?' })
      ).status
    ).toBe(401);

    const token = await loginAsAdmin();

    const blankRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: '   ' });
    expect(blankRes.status).toBe(400);

    const longRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'a'.repeat(501) });
    expect(longRes.status).toBe(400);

    const badFilterRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Any battery issues?', productId: 'bad-id' });
    expect(badFilterRes.status).toBe(400);
  });

  test('POST /api/insights/ask propagates filters, returns grounded MongoDB sources, strips invalid citations, and excludes deleted reviews', async () => {
    const token = await loginAsAdmin();
    process.env.PINECONE_API_KEY = 'pcsk_test_key';
    process.env.AI_API_KEY = 'test-gemini-key';

    const review1Res = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'My iPhone 16 Pro gets noticeably overheating when fast charging.',
    });
    const review2Res = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 15',
      category: 'Battery',
      message: 'Battery life on iPhone 15 is solid all day.',
    });
    const review1Id = review1Res.body.feedback._id;
    const review2Id = review2Res.body.feedback._id;

    // Pinecone returns review1 and review2
    fakePineconeDocs.search.mockResolvedValueOnce({
      matches: [
        { _id: review1Id, _score: 0.89 },
        { _id: review2Id, _score: 0.45 },
      ],
    });

    // Gemini cites review1 + an invented ID -> invented ID is stripped, original MongoDB message returned
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        answer:
          'One iPhone 16 Pro review reports overheating during fast charging.',
        citedIds: [review1Id, '507f1f77bcf86cd799439999'],
      }),
    });

    const askRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({
        question: 'Which iPhone reviews mention overheating?',
        productId: iphoneId.toString(),
        category: 'Battery',
      });

    expect(askRes.status).toBe(200);
    expect(fakePineconeDocs.search).toHaveBeenCalledWith(
      expect.objectContaining({
        scoreBy: [
          {
            type: 'embed',
            field: 'chunk_text',
            query: 'Which iPhone reviews mention overheating?',
          },
        ],
        filter: {
          productId: { $eq: iphoneId.toString() },
          category: { $eq: 'Battery' },
        },
      })
    );
    expect(askRes.body).toEqual({
      answer:
        'One iPhone 16 Pro review reports overheating during fast charging.',
      sources: [
        {
          id: review1Id,
          product: 'iPhone',
          model: 'iPhone 16 Pro',
          category: 'Battery',
          message:
            'My iPhone 16 Pro gets noticeably overheating when fast charging.',
        },
      ],
    });

    // Empty Pinecone matches -> insufficient evidence without calling Gemini
    fakePineconeDocs.search.mockResolvedValueOnce({ matches: [] });
    const emptyRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Any reports about cracked screens?' });
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.sources).toEqual([]);
    expect(emptyRes.body.answer).toMatch(/not enough relevant feedback/i);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // Deleted review in MongoDB even if Pinecone still returns its ID -> excluded!
    await request(app)
      .delete(`/api/feedback/${review1Id}`)
      .set('Authorization', `Bearer ${token}`);

    fakePineconeDocs.search.mockResolvedValueOnce({
      matches: [{ _id: review1Id, _score: 0.91 }],
    });

    const staleRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Which iPhone reviews mention overheating?' });
    expect(staleRes.status).toBe(200);
    expect(staleRes.body.sources).toEqual([]);
    expect(staleRes.body.answer).toMatch(/not enough relevant feedback/i);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  test('POST /api/insights/ask returns 503 on Pinecone or Gemini failure without falling back to all reviews', async () => {
    const token = await loginAsAdmin();

    const submitRes = await request(app).post('/api/feedback').send({
      productId: iphoneId.toString(),
      model: 'iPhone 16 Pro',
      category: 'Battery',
      message: 'Overheating issue while charging overnight.',
    });
    const reviewId = submitRes.body.feedback._id;

    // Pinecone unconfigured -> 503
    process.env.PINECONE_API_KEY = '';
    process.env.AI_API_KEY = 'test-gemini-key';
    const noPineconeRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Which reviews mention overheating?' });
    expect(noPineconeRes.status).toBe(503);
    expect(mockGenerateContent).not.toHaveBeenCalled();

    // Pinecone search error -> 503
    process.env.PINECONE_API_KEY = 'pcsk_test_key';
    fakePineconeDocs.search.mockRejectedValueOnce(new Error('Pinecone timeout'));
    const pineconeErrRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Which reviews mention overheating?' });
    expect(pineconeErrRes.status).toBe(503);
    expect(mockGenerateContent).not.toHaveBeenCalled();

    // Gemini error -> 503
    fakePineconeDocs.search.mockResolvedValueOnce({
      matches: [{ _id: reviewId, _score: 0.9 }],
    });
    mockGenerateContent.mockRejectedValueOnce(new Error('Gemini quota exceeded'));
    const geminiErrRes = await request(app)
      .post('/api/insights/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: 'Which reviews mention overheating?' });
    expect(geminiErrRes.status).toBe(503);
  });
});
