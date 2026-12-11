const express = require('express');
const cors = require('cors');
const { getEnv } = require('./config/env');
const db = require('./config/db');
const { isAiConfigured } = require('./services/aiService');
const authRoutes = require('./modules/auth/auth.routes');
const productRoutes = require('./modules/products/products.routes');
const feedbackRoutes = require('./modules/feedback/feedback.routes');
const insightsRoutes = require('./modules/insights/insights.routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { AppError } = require('./utils/errors');

function createApp() {
  const app = express();
  const env = getEnv();

  const allowedOrigins = env.frontendOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no Origin header (e.g. Postman, curl, server-to-server)
        if (!origin) {
          return callback(null, true);
        }
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(
          new AppError(403, `Origin ${origin} is not allowed by CORS.`)
        );
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: ['X-Cache'],
    })
  );

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'ok',
      database: db.isDatabaseConnected() ? 'connected' : 'disconnected',
      aiConfigured: isAiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/insights', insightsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

module.exports = app;
module.exports.createApp = createApp;
