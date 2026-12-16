const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User } = require('../models');
const { AppError, asyncHandler, cleanStr } = require('../utils/helpers');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const sign = (user) => jwt.sign({ id: user._id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 72) throw new AppError('Password must be 8-72 characters', 400);
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new AppError('Password must contain at least one letter and one number', 400);
}

exports.register = asyncHandler(async (req, res) => {
  const name = cleanStr(req.body.name, 80);
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const { password } = req.body;
  if (name.length < 2) throw new AppError('Name must be at least 2 characters', 400);
  if (!EMAIL_RE.test(email)) throw new AppError('Enter a valid email address', 400);
  validatePassword(password);
  if (await User.exists({ email })) throw new AppError('An account with this email already exists', 409);
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  const user = await User.create({ name, email, password: hash });
  res.status(201).json({ token: sign(user), user });
});

exports.login = asyncHandler(async (req, res) => {
  const email = cleanStr(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = await User.findOne({ email }).select('+password');
  // same message for unknown email / wrong password (no account enumeration)
  const ok = user && (await bcrypt.compare(password, user.password));
  if (!ok) throw new AppError('Invalid email or password', 401);
  res.json({ token: sign(user), user });
});

exports.me = asyncHandler(async (req, res) => res.json({ user: req.user }));
exports.validatePassword = validatePassword;
