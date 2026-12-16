const { Category, Document } = require('../models');
const { AppError, asyncHandler, assertId, cleanStr } = require('../utils/helpers');

exports.list = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const [cats, counts] = await Promise.all([
    Category.find({ userId }).sort('name').lean(),
    Document.aggregate([{ $match: { userId, categoryId: { $ne: null } } }, { $group: { _id: '$categoryId', count: { $sum: 1 } } }]),
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({ categories: cats.map((c) => ({ ...c, documentCount: map.get(String(c._id)) || 0 })) });
});

exports.create = asyncHandler(async (req, res) => {
  const category = await Category.create({ userId: req.user._id, name: cleanStr(req.body.name, 60), ...(req.body.color ? { color: req.body.color } : {}) });
  res.status(201).json({ category });
});

exports.update = asyncHandler(async (req, res) => {
  const cat = await Category.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!cat) throw new AppError('Category not found', 404);
  if (req.body.name !== undefined) cat.name = cleanStr(req.body.name, 60);
  if (req.body.color !== undefined) cat.color = req.body.color;
  await cat.save();
  res.json({ category: cat });
});

exports.remove = asyncHandler(async (req, res) => {
  const cat = await Category.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!cat) throw new AppError('Category not found', 404);
  await Document.updateMany({ userId: req.user._id, categoryId: cat._id }, { categoryId: null });
  await cat.deleteOne();
  res.json({ message: 'Category deleted' });
});
