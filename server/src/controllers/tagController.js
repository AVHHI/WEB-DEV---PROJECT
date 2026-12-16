const { Tag, Document } = require('../models');
const { AppError, asyncHandler, assertId, cleanStr } = require('../utils/helpers');

exports.list = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const [tags, counts] = await Promise.all([
    Tag.find({ userId }).sort('name').lean(),
    Document.aggregate([{ $match: { userId } }, { $unwind: '$tags' }, { $group: { _id: '$tags', count: { $sum: 1 } } }]),
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({ tags: tags.map((t) => ({ ...t, documentCount: map.get(String(t._id)) || 0 })) });
});

exports.create = asyncHandler(async (req, res) => {
  const name = cleanStr(req.body.name, 40).toLowerCase();
  const tag = await Tag.create({ userId: req.user._id, name });
  res.status(201).json({ tag });
});

exports.update = asyncHandler(async (req, res) => {
  const tag = await Tag.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!tag) throw new AppError('Tag not found', 404);
  tag.name = cleanStr(req.body.name, 40).toLowerCase();
  await tag.save();
  res.json({ tag });
});

exports.remove = asyncHandler(async (req, res) => {
  const tag = await Tag.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!tag) throw new AppError('Tag not found', 404);
  await Document.updateMany({ userId: req.user._id, tags: tag._id }, { $pull: { tags: tag._id } });
  await tag.deleteOne();
  res.json({ message: 'Tag deleted' });
});
