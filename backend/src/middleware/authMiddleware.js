const jwt = require('jsonwebtoken');
const { getEnv } = require('../config/env');
const { AppError } = require('../utils/errors');

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Authorization Bearer token is required.'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'Authorization Bearer token is required.'));
  }

  const env = getEnv();
  if (!env.jwtSecret) {
    return next(
      new AppError(500, 'JWT_SECRET is not configured on the server.')
    );
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (!payload || payload.role !== 'admin' || !payload.sub) {
      return next(new AppError(403, 'Admin access is required.'));
    }

    req.admin = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(new AppError(401, 'Session token has expired. Please log in again.'));
    }
    return next(new AppError(401, 'Invalid authorization token.'));
  }
}

module.exports = { requireAdmin };
