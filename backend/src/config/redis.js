const { createClient } = require('redis');

let client = null;
let connectPromise = null;
let hasLoggedUnavailable = false;

function sanitizeRedisError(error) {
  if (!error) return 'unknown error';
  if (error.code) return String(error.code);
  const raw = typeof error.message === 'string' ? error.message : 'connection error';
  return raw.replace(/rediss?:\/\/[^@\s]+@/gi, 'redis://[redacted]@');
}

function getRedisUrl() {
  return typeof process.env.REDIS_URL === 'string'
    ? process.env.REDIS_URL.trim()
    : '';
}

function createSingletonClient(redisUrl) {
  const redisClient = createClient({
    url: redisUrl,
    socket: {
      connectTimeout: 1500,
      reconnectStrategy: (retries) => Math.min(retries * 250, 5000),
    },
  });

  redisClient.on('error', (error) => {
    if (!hasLoggedUnavailable) {
      hasLoggedUnavailable = true;
      console.warn('Redis cache unavailable:', sanitizeRedisError(error));
    }
  });

  redisClient.on('ready', () => {
    hasLoggedUnavailable = false;
  });

  return redisClient;
}

async function getRedisClient() {
  const redisUrl = getRedisUrl();
  if (!redisUrl) {
    return null;
  }

  if (!client) {
    client = createSingletonClient(redisUrl);
  }

  if (client.isReady) {
    return client;
  }

  // If the socket is already open and reconnecting in the background, bypass immediately.
  if (client.isOpen) {
    return null;
  }

  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => client)
      .catch((error) => {
        if (!hasLoggedUnavailable) {
          hasLoggedUnavailable = true;
          console.warn('Redis cache unavailable:', sanitizeRedisError(error));
        }
        return null;
      })
      .finally(() => {
        connectPromise = null;
      });
  }

  const connectedClient = await Promise.race([
    connectPromise,
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 1500);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    }),
  ]);

  if (connectedClient && connectedClient.isReady) {
    return connectedClient;
  }

  return null;
}

async function disconnectRedis() {
  if (!client) return;
  const current = client;
  client = null;
  connectPromise = null;
  hasLoggedUnavailable = false;

  if (current.isOpen) {
    try {
      await current.quit();
    } catch {
      if (typeof current.disconnect === 'function') {
        await current.disconnect().catch(() => {});
      }
    }
  }
}

module.exports = {
  sanitizeRedisError,
  getRedisClient,
  disconnectRedis,
};
