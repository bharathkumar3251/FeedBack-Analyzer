const app = require('./app');
const { getEnv } = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const { disconnectRedis } = require('./config/redis');
const {
  startAnalysisWorker,
  stopAnalysisWorker,
} = require('./services/analysisWorker');

async function startServer() {
  const env = getEnv();

  await connectDatabase(env.mongodbUri);
  console.log('Connected to MongoDB.');

  const server = app.listen(env.port, () => {
    console.log(`Backend server listening on http://localhost:${env.port}`);
  });

  startAnalysisWorker();

  const shutdown = async (signal) => {
    console.log(`${signal} received. Shutting down gracefully...`);
    stopAnalysisWorker();
    server.close(async () => {
      await disconnectRedis();
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

startServer().catch((error) => {
  console.error('Failed to start backend server:', error.message);
  process.exit(1);
});
