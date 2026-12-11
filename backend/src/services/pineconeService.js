const pineconeConfig = require('../config/pinecone');
const { AppError } = require('../utils/errors');

function buildPineconeDocument(feedbackDoc) {
  const id = String(feedbackDoc._id);
  const productId = String(feedbackDoc.product?._id || feedbackDoc.product);
  const productName = feedbackDoc.product?.name || 'Apple Product';
  const model = feedbackDoc.model ? String(feedbackDoc.model).trim() : '';
  const category = String(feedbackDoc.category);

  const title = [productName, model || null, category]
    .filter(Boolean)
    .join(' - ');

  const textLines = [
    `Product: ${productName}`,
    model ? `Model: ${model}` : null,
    `Category: ${category}`,
    feedbackDoc.feedbackType ? `Feedback Type: ${feedbackDoc.feedbackType}` : null,
    feedbackDoc.rating ? `Rating: ${feedbackDoc.rating}/5` : null,
    `Feedback: ${feedbackDoc.message}`,
    feedbackDoc.usageImpact ? `Impact: ${feedbackDoc.usageImpact}` : null,
    feedbackDoc.troubleshootingTried
      ? `Troubleshooting: ${feedbackDoc.troubleshootingTried}`
      : null,
    feedbackDoc.suggestedImprovement
      ? `Suggested Improvement: ${feedbackDoc.suggestedImprovement}`
      : null,
  ].filter(Boolean);

  return {
    _id: id,
    title,
    chunk_text: textLines.join('\n'),
    productId,
    category,
    productName,
    model,
  };
}

function buildPineconeFilter(filter = {}) {
  const pineconeFilter = {};
  if (filter.product) {
    pineconeFilter.productId = { $eq: String(filter.product) };
  }
  if (filter.category) {
    pineconeFilter.category = { $eq: String(filter.category) };
  }
  return Object.keys(pineconeFilter).length > 0 ? pineconeFilter : undefined;
}

async function upsertFeedbackBatch(feedbackDocs) {
  if (!Array.isArray(feedbackDocs) || feedbackDocs.length === 0) {
    return { upsertedCount: 0 };
  }

  const index = pineconeConfig.getPineconeNamespaceIndex();
  if (!index) {
    throw new AppError(
      503,
      'Pinecone vector store is not configured. Set PINECONE_API_KEY and PINECONE_INDEX in backend/.env.'
    );
  }

  const documents = feedbackDocs.map(buildPineconeDocument);
  try {
    return await index.documents.upsert({ documents });
  } catch (error) {
    throw new AppError(
      503,
      `Pinecone upsert failed: ${pineconeConfig.sanitizePineconeError(error)}`
    );
  }
}

async function upsertFeedbackDocument(feedbackDoc) {
  return upsertFeedbackBatch([feedbackDoc]);
}

async function deleteFeedbackDocument(feedbackId) {
  const index = pineconeConfig.getPineconeNamespaceIndex();
  if (!index) {
    throw new AppError(
      503,
      'Pinecone vector store is not configured. Set PINECONE_API_KEY and PINECONE_INDEX in backend/.env.'
    );
  }

  try {
    return await index.documents.delete({ ids: [String(feedbackId)] });
  } catch (error) {
    throw new AppError(
      503,
      `Pinecone delete failed: ${pineconeConfig.sanitizePineconeError(error)}`
    );
  }
}

async function searchRelevantFeedback({ question, filter = {}, topK }) {
  const index = pineconeConfig.getPineconeNamespaceIndex();
  if (!index) {
    throw new AppError(
      503,
      'Pinecone vector search is not configured. Set PINECONE_API_KEY and PINECONE_INDEX in backend/.env.'
    );
  }

  const config = pineconeConfig.getPineconeConfig();
  const effectiveTopK = topK || config.topK;
  const pineconeFilter = buildPineconeFilter(filter);

  try {
    const response = await index.documents.search({
      scoreBy: [{ type: 'embed', field: 'chunk_text', query: question }],
      topK: effectiveTopK,
      ...(pineconeFilter ? { filter: pineconeFilter } : {}),
      includeFields: ['title', 'productId', 'category'],
    });

    const rawMatches = Array.isArray(response?.matches) ? response.matches : [];
    const seen = new Set();
    const matches = [];
    for (const match of rawMatches) {
      const id = match?._id ? String(match._id) : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      matches.push({
        id,
        score: typeof match._score === 'number' ? match._score : null,
      });
    }

    return { matches };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      503,
      `Pinecone search is unavailable: ${pineconeConfig.sanitizePineconeError(error)}`
    );
  }
}

module.exports = {
  buildPineconeDocument,
  buildPineconeFilter,
  upsertFeedbackBatch,
  upsertFeedbackDocument,
  deleteFeedbackDocument,
  searchRelevantFeedback,
};
