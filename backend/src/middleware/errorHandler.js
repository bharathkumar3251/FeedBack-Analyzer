const { AppError } = require('../utils/errors');
const { getEnv } = require('../config/env');

function notFoundHandler(req, res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const env = getEnv();

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      message: 'Malformed JSON request body.',
    });
  }

  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({
      message: details[0] || 'Validation failed.',
      details,
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      message: `Invalid ${err.path || 'identifier'} format.`,
    });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      message: 'A record with that unique value already exists.',
    });
  }

  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      message: 'Invalid or expired authentication token.',
    });
  }

  if (env.nodeEnv !== 'test') {
    console.error('Unhandled API error:', err);
  }

  return res.status(500).json({
    message: 'Internal server error.',
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
