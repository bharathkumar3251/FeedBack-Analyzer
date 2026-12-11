const bcrypt = require('bcryptjs');
const { getEnv } = require('../config/env');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const Admin = require('../modules/auth/admin.model');
const Product = require('../modules/products/product.model');

const SEED_PRODUCTS = [
  {
    name: 'iPhone',
    models: [
      'iPhone 16 Pro Max',
      'iPhone 16 Pro',
      'iPhone 16',
      'iPhone 15 Pro',
      'iPhone 15',
      'iPhone 14',
    ],
  },
  {
    name: 'MacBook',
    models: [
      'MacBook Pro 16" (M4)',
      'MacBook Pro 14" (M4)',
      'MacBook Air 15" (M3)',
      'MacBook Air 13" (M3)',
      'MacBook Pro 14" (M3)',
    ],
  },
  {
    name: 'AirPods',
    models: [
      'AirPods Pro (2nd gen)',
      'AirPods 4 (ANC)',
      'AirPods 4',
      'AirPods Max (USB-C)',
      'AirPods (3rd gen)',
    ],
  },
];

async function seedDatabase() {
  const env = getEnv();

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is required in backend/.env to run seed.');
  }
  if (!env.adminEmail || !env.adminPassword) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD are required in backend/.env to run seed.'
    );
  }

  const normalizedEmail = env.adminEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('ADMIN_EMAIL must be a valid email address.');
  }
  if (env.adminPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long.');
  }

  await connectDatabase(env.mongodbUri);

  for (const item of SEED_PRODUCTS) {
    await Product.findOneAndUpdate(
      { name: item.name },
      { $set: { name: item.name, models: item.models } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const passwordHash = await bcrypt.hash(env.adminPassword, 12);
  await Admin.findOneAndUpdate(
    { email: normalizedEmail },
    { $set: { email: normalizedEmail, passwordHash } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  console.log(
    `Seeded ${SEED_PRODUCTS.length} products and admin account (${normalizedEmail}).`
  );
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (error) => {
      console.error('Seed failed:', error.message);
      await disconnectDatabase();
      process.exit(1);
    });
}

module.exports = { seedDatabase, SEED_PRODUCTS };
