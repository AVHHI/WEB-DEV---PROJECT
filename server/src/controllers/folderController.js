const { Folder, Document } = require('../models');
const { AppError, asyncHandler, assertId, cleanStr } = require('../utils/helpers');

async function checkParent(userId, parentId, selfId) {
  if (!parentId) return null;
  assertId(parentId, 'parent folder');
  let cur = await Folder.findOne({ _id: parentId, userId });
  if (!cur) throw new AppError('Parent folder not found', 404);
  // prevent cycles: walk up the chain
  for (let i = 0; cur && i < 50; i += 1) {
    if (selfId && String(cur._id) === String(selfId)) throw new AppError('A folder cannot be moved into itself or its children', 400);
    cur = cur.parentId ? await Folder.findOne({ _id: cur.parentId, userId }) : null;
  }
  return parentId;
}

exports.list = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const [folders, counts] = await Promise.all([
    Folder.find({ userId }).sort('name').lean(),
    Document.aggregate([{ $match: { userId } }, { $group: { _id: '$folderId', count: { $sum: 1 } } }]),
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({
    folders: folders.map((f) => ({ ...f, documentCount: map.get(String(f._id)) || 0 })),
    unfiledCount: map.get('null') || 0,
  });
});

exports.create = asyncHandler(async (req, res) => {
  const name = cleanStr(req.body.name, 80);
  const parentId = await checkParent(req.user._id, req.body.parentId || null);
  const folder = await Folder.create({ userId: req.user._id, name, parentId });
  res.status(201).json({ folder });
});

exports.update = asyncHandler(async (req, res) => {
  const folder = await Folder.findOne({ _id: assertId(req.params.id), userId: req.user._id });
  if (!folder) throw new AppError('Folder not found', 404);
  if (req.body.name !== undefined) folder.name = cleanStr(req.body.name, 80);
  if (req.body.parentId !== undefined) folder.parentId = await checkParent(req.user._id, req.body.parentId || null, folder._id);
  await folder.save();
  res.json({ folder });
});

exports.remove = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const folder = await Folder.findOne({ _id: assertId(req.params.id), userId });
  if (!folder) throw new AppError('Folder not found', 404);
  if (await Folder.exists({ userId, parentId: folder._id })) throw new AppError('Folder contains sub-folders. Move or delete them first', 409);
  await Document.updateMany({ userId, folderId: folder._id }, { folderId: null }); // documents are kept, moved to "Unfiled"
  await folder.deleteOne();
  res.json({ message: 'Folder deleted. Its documents were moved to Unfiled' });
});
