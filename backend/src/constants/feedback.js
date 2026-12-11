const CATEGORIES = [
  'Battery',
  'Performance',
  'Connectivity',
  'Quality',
  'Other',
];

const FEEDBACK_TYPES = [
  'Complaint',
  'Suggestion',
  'Appreciation',
  'Question',
];

const RESOLUTION_STATUSES = ['Yes', 'Partially', 'No'];

const SENTIMENTS = ['positive', 'neutral', 'negative'];

const ANALYSIS_STATUSES = ['pending', 'completed', 'failed'];

const COMPLAINT_ONLY_FIELDS = [
  'issueFrequency',
  'issueStarted',
  'usageImpact',
  'troubleshootingTried',
  'resolutionStatus',
];

module.exports = {
  CATEGORIES,
  FEEDBACK_TYPES,
  RESOLUTION_STATUSES,
  SENTIMENTS,
  ANALYSIS_STATUSES,
  COMPLAINT_ONLY_FIELDS,
};
