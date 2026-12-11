const mongoose = require('mongoose');
const {
  CATEGORIES,
  FEEDBACK_TYPES,
  RESOLUTION_STATUSES,
  SENTIMENTS,
  ANALYSIS_STATUSES,
} = require('../../constants/feedback');

const feedbackSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    model: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    category: {
      type: String,
      required: true,
      enum: CATEGORIES,
      index: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: null,
    },
    feedbackType: {
      type: String,
      enum: [...FEEDBACK_TYPES, null],
      default: null,
    },
    usageDuration: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
    },
    softwareVersion: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
    },
    usageContext: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null,
    },
    issueFrequency: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
    },
    issueStarted: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
    },
    usageImpact: {
      type: String,
      trim: true,
      maxlength: 300,
      default: null,
    },
    troubleshootingTried: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    resolutionStatus: {
      type: String,
      enum: [...RESOLUTION_STATUSES, null],
      default: null,
    },
    suggestedImprovement: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    sentiment: {
      type: String,
      enum: [...SENTIMENTS, null],
      default: null,
    },
    analysisStatus: {
      type: String,
      required: true,
      enum: ANALYSIS_STATUSES,
      default: 'pending',
      index: true,
    },
    analysisAttempts: {
      type: Number,
      default: 0,
    },
    nextRetryAt: {
      type: Date,
      default: null,
      index: true,
    },
    lastAnalysisError: {
      type: String,
      default: null,
    },
    vectorSyncStatus: {
      type: String,
      enum: ['pending', 'synced', 'failed'],
      default: 'pending',
      index: true,
    },
    vectorSyncAttempts: {
      type: Number,
      default: 0,
    },
    vectorNextRetryAt: {
      type: Date,
      default: null,
      index: true,
    },
    vectorLastSyncError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'feedback',
  }
);

const Feedback = mongoose.model('Feedback', feedbackSchema);

module.exports = Feedback;
