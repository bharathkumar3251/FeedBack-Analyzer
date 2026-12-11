const mongoose = require('mongoose');

async function connectDatabase(mongodbUri) {
  if (!mongodbUri) {
    throw new Error(
      'MONGODB_URI is not configured. Set MONGODB_URI in backend/.env before starting the server.'
    );
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(mongodbUri, {
    serverSelectionTimeoutMS: 5000,
  });

  return mongoose.connection;
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  connectDatabase,
  isDatabaseConnected,
  disconnectDatabase,
};
