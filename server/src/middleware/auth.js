const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User } = require('../models');
const { AppError, asyncHandler } = require('../utils/helpers');

module.exports = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new AppError('Authentication required', 401);
  const payload = jwt.verify(token, config.jwtSecret); // JWT errors handled centrally -> 401
  const user = await User.findById(payload.id);
  if (!user) throw new AppError('User no longer exists', 401);
  req.user = user;
  next();
});
