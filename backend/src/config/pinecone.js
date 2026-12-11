const { Pinecone } = require('@pinecone-database/pinecone');

let pineconeClient = null;
let cachedApiKey = '';

function getPineconeConfig() {
  const apiKey =
    typeof process.env.PINECONE_API_KEY === 'string'
      ? process.env.PINECONE_API_KEY.trim()
      : '';
  const indexName =
    typeof process.env.PINECONE_INDEX === 'string'
      ? process.env.PINECONE_INDEX.trim()
      : '';
  const namespace =
    typeof process.env.PINECONE_NAMESPACE === 'string' &&
    process.env.PINECONE_NAMESPACE.trim()
      ? process.env.PINECONE_NAMESPACE.trim()
      : 'apple-feedback';
  const topK = Number(process.env.PINECONE_TOP_K) || 8;

  return { apiKey, indexName, namespace, topK };
}

function isPineconeConfigured() {
  const { apiKey, indexName } = getPineconeConfig();
  return Boolean(apiKey && indexName);
}

function sanitizePineconeError(error) {
  if (!error) return 'unknown Pinecone error';
  const raw =
    typeof error.message === 'string' ? error.message : 'Pinecone request failed';
  return raw.replace(/pcsk_[A-Za-z0-9_-]+/g, '[redacted]');
}

function getPineconeClient() {
  const { apiKey } = getPineconeConfig();
  if (!apiKey) {
    return null;
  }
  if (!pineconeClient || cachedApiKey !== apiKey) {
    pineconeClient = new Pinecone({ apiKey });
    cachedApiKey = apiKey;
  }
  return pineconeClient;
}

function getPineconeNamespaceIndex() {
  const { indexName, namespace } = getPineconeConfig();
  const client = getPineconeClient();
  if (!client || !indexName) {
    return null;
  }
  return client.index({ name: indexName, namespace });
}

module.exports = {
  getPineconeConfig,
  isPineconeConfigured,
  sanitizePineconeError,
  getPineconeClient,
  getPineconeNamespaceIndex,
};
