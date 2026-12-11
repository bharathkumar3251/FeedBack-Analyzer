const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Admin = require('./admin.model');
const { getEnv } = require('../../config/env');
const { AppError, asyncHandler } = require('../../utils/errors');

const login = asyncHandler(async (req, res) => {
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
  const password =
    typeof req.body?.password === 'string' ? req.body.password : '';

  const email = rawEmail.trim().toLowerCase();
  if (!email || !password) {
    throw new AppError(400, 'Email and password are required.');
  }

  const env = getEnv();
  if (!env.jwtSecret) {
    throw new AppError(500, 'JWT_SECRET is not configured on the server.');
  }

  const admin = await Admin.findOne({ email });
  if (!admin) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const isPasswordValid = await bcrypt.compare(password, admin.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const token = jwt.sign(
    {
      sub: admin._id.toString(),
      email: admin.email,
      role: 'admin',
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  res.status(200).json({
    token,
    expiresIn: env.jwtExpiresIn,
    admin: {
      id: admin._id.toString(),
      email: admin.email,
    },
  });
});

module.exports = { login };
