const { Notification } = require('../models');
const reminderJob = require('../services/reminderJob');
const { AppError, asyncHandler, assertId, pagination } = require('../utils/helpers');

exports.list = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  await reminderJob.tick().catch(() => {}); // refresh due reminders so the bell is accurate right now
  const filter = { userId };
  if (req.query.unread === 'true') filter.read = false;
  const { page, limit, skip } = pagination(req.query, 30, 100);
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, read: false }),
  ]);
  res.json({ notifications, total, unreadCount, page, limit });
});

exports.unreadCount = asyncHandler(async (req, res) => {
  res.json({ unreadCount: await Notification.countDocuments({ userId: req.user._id, read: false }) });
});

exports.markRead = asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: assertId(req.params.id), userId: req.user._id }, { read: true }, { new: true });
  if (!n) throw new AppError('Notification not found', 404);
  res.json({ notification: n });
});

exports.markAllRead = asyncHandler(async (req, res) => {
  const r = await Notification.updateMany({ userId: req.user._id, read: false }, { read: true });
  res.json({ updated: r.modifiedCount });
});

exports.remove = asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndDelete({ _id: assertId(req.params.id), userId: req.user._id });
  if (!n) throw new AppError('Notification not found', 404);
  res.json({ message: 'Notification deleted' });
});

exports.clearAll = asyncHandler(async (req, res) => {
  const r = await Notification.deleteMany({ userId: req.user._id });
  res.json({ deleted: r.deletedCount });
});
