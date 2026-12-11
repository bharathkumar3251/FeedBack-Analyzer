const mockGenerateContent = jest.fn();
const mockGoogleGenAI = jest.fn().mockImplementation(() => ({
  models: {
    generateContent: mockGenerateContent,
  },
}));

jest.mock('@google/genai', () => ({
  GoogleGenAI: mockGoogleGenAI,
}));

const aiService = require('../../src/services/aiService');
const analysisWorker = require('../../src/services/analysisWorker');
const Feedback = require('../../src/modules/feedback/feedback.model');
const db = require('../../src/config/db');

describe('aiService and analysisWorker', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.AI_API_KEY = 'test-ai-key';
    process.env.AI_MODEL = 'gemini-2.5-flash';
    process.env.AI_RETRY_DELAY_MS = '60000';
    mockGenerateContent.mockReset();
    mockGoogleGenAI.mockClear();
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  test('validateSentimentValue accepts valid sentiments and rejects invalid ones', () => {
    expect(aiService.validateSentimentValue(' Positive ')).toBe('positive');
    expect(aiService.validateSentimentValue('neutral')).toBe('neutral');
    expect(aiService.validateSentimentValue('NEGATIVE')).toBe('negative');
    expect(() => aiService.validateSentimentValue('mixed')).toThrow(
      /unsupported sentiment/i
    );
  });

  test('validateSummaryResponse filters out non-matching or fabricated reviewIds', () => {
    const validated = aiService.validateSummaryResponse(
      {
        summary: 'Users reported battery drain and Bluetooth drops.',
        recurringIssues: [
          {
            title: 'Battery drain',
            description: 'High idle drain reported.',
            reviewIds: ['id-1', 'hallucinated-id', 'id-1'],
          },
          {
            title: 'Unsupported issue',
            description: 'No valid IDs here.',
            reviewIds: ['fake-id'],
          },
        ],
      },
      ['id-1', 'id-2']
    );

    expect(validated.summary).toBe(
      'Users reported battery drain and Bluetooth drops.'
    );
    expect(validated.recurringIssues).toEqual([
      {
        title: 'Battery drain',
        description: 'High idle drain reported.',
        reviewIds: ['id-1'],
      },
    ]);
  });

  test('summarizeFeedback returns empty result without calling provider when no reviews match', async () => {
    delete process.env.AI_API_KEY;

    const result = await aiService.summarizeFeedback([]);
    expect(result).toEqual({
      totalAnalyzed: 0,
      summary: '',
      recurringIssues: [],
    });
    expect(mockGoogleGenAI).not.toHaveBeenCalled();
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  test('summarizeFeedback throws 503 when AI is not configured for non-empty reviews', async () => {
    delete process.env.AI_API_KEY;

    await expect(
      aiService.summarizeFeedback([
        {
          _id: '507f1f77bcf86cd799439011',
          category: 'Battery',
          message: 'Battery life dropped sharply after update.',
        },
      ])
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  test('summarizeFeedback calls GoogleGenAI with AI_API_KEY and AI_MODEL and validates reviewIds', async () => {
    process.env.AI_MODEL = 'gemini-2.5-pro';
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        summary: 'Battery drain is the primary recurring complaint.',
        recurringIssues: [
          {
            title: 'Overnight drain',
            description: 'Significant idle battery drop.',
            reviewIds: ['507f1f77bcf86cd799439011', 'invented-id'],
          },
        ],
      }),
    });

    const result = await aiService.summarizeFeedback([
      {
        _id: '507f1f77bcf86cd799439011',
        product: { name: 'iPhone' },
        category: 'Battery',
        message: 'Battery drops 15% overnight on standby.',
      },
    ]);

    expect(mockGoogleGenAI).toHaveBeenCalledWith({ apiKey: 'test-ai-key' });
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-pro',
      })
    );
    expect(result).toEqual({
      totalAnalyzed: 1,
      summary: 'Battery drain is the primary recurring complaint.',
      recurringIssues: [
        {
          title: 'Overnight drain',
          description: 'Significant idle battery drop.',
          reviewIds: ['507f1f77bcf86cd799439011'],
        },
      ],
    });
  });

  test('processFeedbackItem marks review completed on valid AI response', async () => {
    jest.spyOn(db, 'isDatabaseConnected').mockReturnValue(true);

    const mockDoc = {
      _id: '507f1f77bcf86cd799439011',
      category: 'Battery',
      message: 'Battery life is awesome and lasts two full days.',
      analysisStatus: 'pending',
      analysisAttempts: 0,
      sentiment: null,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(Feedback, 'findById').mockResolvedValue(mockDoc);

    mockGenerateContent.mockResolvedValue({
      text: '{"sentiment":"positive"}',
    });

    const updated = await analysisWorker.processFeedbackItem(mockDoc._id);
    expect(mockGoogleGenAI).toHaveBeenCalledWith({ apiKey: 'test-ai-key' });
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-flash',
      })
    );
    expect(updated.sentiment).toBe('positive');
    expect(updated.analysisStatus).toBe('completed');
    expect(updated.nextRetryAt).toBeNull();
    expect(mockDoc.save).toHaveBeenCalledTimes(1);
  });

  test('processFeedbackItem preserves review and schedules retry on AI provider failure', async () => {
    jest.spyOn(db, 'isDatabaseConnected').mockReturnValue(true);

    const mockDoc = {
      _id: '507f1f77bcf86cd799439012',
      category: 'Connectivity',
      message: 'AirPods disconnect during Teams calls occasionally.',
      analysisStatus: 'pending',
      analysisAttempts: 0,
      sentiment: null,
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(Feedback, 'findById').mockResolvedValue(mockDoc);

    mockGenerateContent.mockRejectedValue(new Error('Gemini service unavailable'));

    const before = Date.now();
    const updated = await analysisWorker.processFeedbackItem(mockDoc._id);

    expect(updated.sentiment).toBeNull();
    expect(updated.analysisStatus).toBe('failed');
    expect(updated.analysisAttempts).toBe(1);
    expect(updated.nextRetryAt).toBeInstanceOf(Date);
    expect(updated.nextRetryAt.getTime()).toBeGreaterThanOrEqual(
      before + 55000
    );
    expect(mockDoc.save).toHaveBeenCalledTimes(1);
  });
});
