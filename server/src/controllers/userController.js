const bcrypt = require('bcrypt');
const config = require('../config/env');
const { User } = require('../models');
const { AppError, asyncHandler, cleanStr } = require('../utils/helpers');
const { validatePassword } = require('./authController');

exports.getProfile = asyncHandler(async (req, res) => res.json({ user: req.user }));

exports.updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (req.body.name !== undefined) {
    const name = cleanStr(req.body.name, 80);
    if (name.length < 2) throw new AppError('Name must be at least 2 characters', 400);
    user.name = name;
  }
  if (req.body.newPassword) {
    if (!(await bcrypt.compare(String(req.body.currentPassword || ''), user.password))) throw new AppError('Current password is incorrect', 401);
    validatePassword(req.body.newPassword);
    user.password = await bcrypt.hash(req.body.newPassword, config.bcryptRounds);
  }
  await user.save();
  res.json({ user });
});
