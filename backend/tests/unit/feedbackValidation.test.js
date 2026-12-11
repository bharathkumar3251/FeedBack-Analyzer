const mongoose = require('mongoose');
const {
  validateCreateFeedbackPayload,
  validateFeedbackFilters,
  validateUpdateFeedbackPayload,
} = require('../../src/modules/feedback/feedback.validation');

describe('feedback validation business logic', () => {
  const sampleProduct = {
    _id: new mongoose.Types.ObjectId(),
    name: 'iPhone',
    models: ['iPhone 16 Pro', 'iPhone 15'],
  };

  test('accepts valid minimal feedback and forces sentiment=null and analysisStatus=pending', () => {
    const result = validateCreateFeedbackPayload(
      {
        productId: sampleProduct._id.toString(),
        category: 'Battery',
        message: '   Battery drains noticeably overnight after recent update.   ',
      },
      sampleProduct
    );

    expect(result.product).toEqual(sampleProduct._id);
    expect(result.category).toBe('Battery');
    expect(result.message).toBe(
      'Battery drains noticeably overnight after recent update.'
    );
    expect(result.sentiment).toBeNull();
    expect(result.analysisStatus).toBe('pending');
    expect(result.model).toBeNull();
  });

  test('rejects client-supplied sentiment or analysisStatus', () => {
    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Battery',
          message: 'Valid feedback message for testing.',
          sentiment: 'positive',
        },
        sampleProduct
      )
    ).toThrow(/sentiment and analysisStatus/i);

    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Battery',
          message: 'Valid feedback message for testing.',
          analysisStatus: 'completed',
        },
        sampleProduct
      )
    ).toThrow(/sentiment and analysisStatus/i);
  });

  test('enforces trimmed message length between 10 and 2000 characters', () => {
    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Quality',
          message: '   short   ',
        },
        sampleProduct
      )
    ).toThrow(/10 and 2000/i);

    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Quality',
          message: 'a'.repeat(2001),
        },
        sampleProduct
      )
    ).toThrow(/10 and 2000/i);
  });

  test('validates model belongs to selected product', () => {
    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          model: 'MacBook Pro 14" (M4)',
          category: 'Performance',
          message: 'This model should not pass for iPhone.',
        },
        sampleProduct
      )
    ).toThrow(/does not belong to product/i);
  });

  test('validates rating range 1 to 5 integers', () => {
    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Performance',
          message: 'Testing invalid rating out of bounds.',
          rating: 6,
        },
        sampleProduct
      )
    ).toThrow(/between 1 and 5/i);

    expect(() =>
      validateCreateFeedbackPayload(
        {
          productId: sampleProduct._id.toString(),
          category: 'Performance',
          message: 'Testing invalid non-integer rating.',
          rating: 4.5,
        },
        sampleProduct
      )
    ).toThrow(/between 1 and 5/i);
  });

  test('clears complaint-only fields when feedbackType is not Complaint', () => {
    const result = validateCreateFeedbackPayload(
      {
        productId: sampleProduct._id.toString(),
        category: 'Other',
        feedbackType: 'Suggestion',
        message: 'Would love better battery health reporting in settings.',
        issueFrequency: 'Daily',
        issueStarted: 'Last week',
        usageImpact: 'Moderate',
        troubleshootingTried: 'Restarted device',
        resolutionStatus: 'No',
      },
      sampleProduct
    );

    expect(result.feedbackType).toBe('Suggestion');
    expect(result.issueFrequency).toBeNull();
    expect(result.issueStarted).toBeNull();
    expect(result.usageImpact).toBeNull();
    expect(result.troubleshootingTried).toBeNull();
    expect(result.resolutionStatus).toBeNull();
  });

  test('keeps complaint-only fields when feedbackType is Complaint', () => {
    const result = validateCreateFeedbackPayload(
      {
        productId: sampleProduct._id.toString(),
        model: 'iPhone 16 Pro',
        category: 'Connectivity',
        feedbackType: 'Complaint',
        message: 'Wi-Fi drops intermittently after waking the phone.',
        issueFrequency: 'Several times a day',
        issueStarted: 'After updating to iOS 18.2',
        usageImpact: 'Interrupts calls',
        troubleshootingTried: 'Reset network settings',
        resolutionStatus: 'No',
      },
      sampleProduct
    );

    expect(result.issueFrequency).toBe('Several times a day');
    expect(result.resolutionStatus).toBe('No');
  });

  test('validates filters individually and together', () => {
    const validId = sampleProduct._id.toString();
    expect(validateFeedbackFilters({ productId: validId })).toEqual({
      product: validId,
    });
    expect(validateFeedbackFilters({ category: 'Battery' })).toEqual({
      category: 'Battery',
    });
    expect(
      validateFeedbackFilters({ productId: validId, category: 'Battery' })
    ).toEqual({
      product: validId,
      category: 'Battery',
    });
    expect(() =>
      validateFeedbackFilters({ productId: 'not-an-id' })
    ).toThrow(/Invalid productId/i);
  });

  test('validates update payload restricts to category and model', () => {
    expect(
      validateUpdateFeedbackPayload(
        { category: 'Quality', model: 'iPhone 15' },
        sampleProduct
      )
    ).toEqual({ category: 'Quality', model: 'iPhone 15' });

    expect(() =>
      validateUpdateFeedbackPayload({ sentiment: 'positive' }, sampleProduct)
    ).toThrow(/Only category and model/i);

    expect(() =>
      validateUpdateFeedbackPayload({ model: 'AirPods 4' }, sampleProduct)
    ).toThrow(/does not belong to product/i);
  });
});
