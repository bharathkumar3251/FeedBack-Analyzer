const db = require('../config/db');
const { AppError } = require('../utils/errors');

function requireDatabase(req, res, next) {
  if (!db.isDatabaseConnected()) {
    return next(
      new AppError(
        503,
        'Database is unavailable. Ensure MONGODB_URI is configured and MongoDB is running.'
      )
    );
  }
  return next();
}

module.exports = { requireDatabase };
