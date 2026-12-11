const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function getEnv() {
  return {
    port: Number(process.env.PORT) || 5000,
    nodeEnv: process.env.NODE_ENV || 'development',
    frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    mongodbUri: process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '',
    redisUrl: process.env.REDIS_URL ? process.env.REDIS_URL.trim() : '',
    pineconeApiKey: process.env.PINECONE_API_KEY
      ? process.env.PINECONE_API_KEY.trim()
      : '',
    pineconeIndex: process.env.PINECONE_INDEX
      ? process.env.PINECONE_INDEX.trim()
      : '',
    pineconeNamespace: (
      process.env.PINECONE_NAMESPACE || 'apple-feedback'
    ).trim(),
    pineconeTopK: Number(process.env.PINECONE_TOP_K) || 8,
    pineconeSyncRetryDelayMs:
      Number(process.env.PINECONE_SYNC_RETRY_DELAY_MS) || 60000,
    jwtSecret: process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
    adminEmail: process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim() : '',
    adminPassword: process.env.ADMIN_PASSWORD || '',
    aiProvider: (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase(),
    aiApiKey: process.env.AI_API_KEY ? process.env.AI_API_KEY.trim() : '',
    aiModel: (process.env.AI_MODEL || 'gemini-2.5-flash').trim(),
    aiRetryDelayMs: Number(process.env.AI_RETRY_DELAY_MS) || 60000,
    aiWorkerIntervalMs: Number(process.env.AI_WORKER_INTERVAL_MS) || 30000,
  };
}

module.exports = { getEnv };
