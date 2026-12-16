const { Reminder, Document } = require('../models');
const logActivity = require('../services/activity');
const { AppError, asyncHandler, assertId, cleanStr, parseDate } = require('../utils/helpers');

const POP = { path: 'documentId', select: 'originalName' };

async function checkDoc(userId, id) {
  if (!id) return null;
  assertId(String(id), 'documentId');
  if (!(await Document.exists({ _id: id, userId }))) throw new AppError('Document not found', 404);
  return id;
}

exports.list = asyncHandler(async (req, res) => {
  const filter = { userId: req.user._id };
  if (req.query.documentId) filter.documentId = assertId(String(req.query.documentId), 'documentId');
  if (req.query.status === 'upcoming') filter.notified = false;
  if (req.query.status === 'done') filter.notified = true;
  const reminders = await Reminder.find(filter).sort({ remindAt: 1 }).limit(200).populate(POP);
  res.json({ reminders });
});

exports.create = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const remindAt = parseDate(req.body.remindAt, 'reminder date');
  if (!remindAt) throw new AppError('Reminder date is required', 400);
  const documentId = await checkDoc(userId, req.body.documentId);
  const reminder = await Reminder.create({ userId, documentId, title: cleanStr(req.body.title, 120), note: cleanStr(req.body.note, 500), remindAt });
  if (documentId) logActivity(userId, documentId, 'reminder_added', { remindAt });
  res.status(201).json({ reminder: await reminder.populate(POP) });
});

exports.update = asyncHandler(async (req, res) => {
  const r = await Reminder.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!r) throw new AppError('Reminder not found', 404);
  if (req.body.title !== undefined) r.title = cleanStr(req.body.title, 120);
  if (req.body.note !== undefined) r.note = cleanStr(req.body.note, 500);
  if (req.body.remindAt !== undefined) { r.remindAt = parseDate(req.body.remindAt, 'reminder date'); r.notified = false; r.notifiedAt = null; }
  if (req.body.documentId !== undefined) r.documentId = await checkDoc(req.user._id, req.body.documentId);
  await r.save();
  res.json({ reminder: await r.populate(POP) });
});

exports.remove = asyncHandler(async (req, res) => {
  const r = await Reminder.findOneAndDelete({ _id: assertId(req.params.id), userId: req.user._id });
  if (!r) throw new AppError('Reminder not found', 404);
  res.json({ message: 'Reminder deleted' });
});
