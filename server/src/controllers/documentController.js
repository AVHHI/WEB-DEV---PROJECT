const path = require('path');
const { Document, Folder, Category, Tag, ExtractedText, DocumentActivity, Reminder, Notification } = require('../models');
const storage = require('../services/storage');
const ocr = require('../services/ocr');
const logActivity = require('../services/activity');
const { AppError, asyncHandler, assertId, isValidId, cleanStr, parseDate, bool, pagination } = require('../utils/helpers');

const POPULATE = [
  { path: 'folderId', select: 'name' },
  { path: 'categoryId', select: 'name color' },
  { path: 'tags', select: 'name' },
];

function shape(doc) {
  const o = doc.toObject ? doc.toObject() : doc;
  const { folderId, categoryId, ...rest } = o;
  delete rest.filePath; delete rest.storedFileName; delete rest.fileHash; // never leak storage internals
  return {
    ...rest,
    folderId: folderId && folderId._id ? folderId._id : folderId || null,
    folder: folderId && folderId._id ? folderId : null,
    categoryId: categoryId && categoryId._id ? categoryId._id : categoryId || null,
    category: categoryId && categoryId._id ? categoryId : null,
  };
}

async function ownedRef(Model, userId, id, label) {
  if (id === undefined || id === null || id === '' || id === 'null') return null;
  assertId(String(id), label);
  if (!(await Model.exists({ _id: id, userId }))) throw new AppError(`${label} not found`, 404);
  return id;
}

async function resolveTags(userId, input) {
  if (input === undefined) return undefined;
  let names = input;
  if (typeof names === 'string') {
    try { const j = JSON.parse(names); names = Array.isArray(j) ? j : names.split(','); } catch { names = names.split(','); }
  }
  if (!Array.isArray(names)) return [];
  names = [...new Set(names.map((n) => cleanStr(n, 40).toLowerCase().replace(/^#/, '')).filter(Boolean))].slice(0, 20);
  const ids = [];
  for (const name of names) {
    let tag = await Tag.findOneAndUpdate({ userId, name }, { $setOnInsert: { userId, name } }, { upsert: true, new: true }).catch(async (e) => {
      if (e.code === 11000) return Tag.findOne({ userId, name });
      throw e;
    });
    ids.push(tag._id);
  }
  return ids;
}

function safeName(raw) {
  const decoded = Buffer.from(raw, 'latin1').toString('utf8'); // multer decodes names as latin1
  const base = path.basename(decoded.replace(/\\/g, '/'));
  return cleanStr(base, 200) || 'document';
}

exports.upload = asyncHandler(async (req, res) => {
  const f = req.file;
  const userId = req.user._id;
  try {
    const fileHash = await storage.hash(f.path);
    const dup = await Document.findOne({ userId, fileHash }).select('originalName');
    if (dup) throw new AppError(`Duplicate file: already uploaded as "${dup.originalName}"`, 409);

    const folderId = await ownedRef(Folder, userId, req.body.folderId, 'Folder');
    const categoryId = await ownedRef(Category, userId, req.body.categoryId, 'Category');
    const tags = (await resolveTags(userId, req.body.tags)) || [];
    const expiryDate = parseDate(req.body.expiryDate, 'expiry date') || null;
    const wantsOcr = req.body.runOcr === undefined ? true : bool(req.body.runOcr);

    const doc = await Document.create({
      userId, originalName: safeName(f.originalname), storedFileName: f.filename, fileType: f.mimetype, fileSize: f.size,
      filePath: storage.ref(userId, f.filename), folderId, categoryId, tags, expiryDate, fileHash,
      ocrStatus: wantsOcr ? 'pending' : 'skipped',
    });
    await logActivity(userId, doc._id, 'uploaded', { size: f.size });
    if (wantsOcr) setImmediate(() => ocr.processDocument(doc)); // background, does not block the response
    const populated = await Document.findById(doc._id).select('-extractedText').populate(POPULATE);
    res.status(201).json({ document: shape(populated) });
  } catch (err) {
    await storage.remove(f.path).catch(() => {});
    throw err;
  }
});

exports.list = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const q = req.query;
  const filter = { userId };
  if (q.folderId === 'root') filter.folderId = null;
  else if (q.folderId) filter.folderId = assertId(String(q.folderId), 'folderId');
  if (q.categoryId === 'none') filter.categoryId = null;
  else if (q.categoryId) filter.categoryId = assertId(String(q.categoryId), 'categoryId');
  if (q.tag) filter.tags = assertId(String(q.tag), 'tag');
  if (bool(q.favourite)) filter.isFavourite = true;
  if (bool(q.expiring)) filter.expiryDate = { $ne: null, $lte: new Date(Date.now() + 30 * 864e5) };
  if (q.ocrStatus) filter.ocrStatus = String(q.ocrStatus);
  if (q.type === 'pdf') filter.fileType = 'application/pdf';
  else if (q.type === 'image') filter.fileType = /^image\//;
  else if (q.type === 'text') filter.fileType = 'text/plain';

  const sorts = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, name: { originalName: 1 }, size: { fileSize: -1 }, expiry: { expiryDate: 1 } };
  const sort = sorts[q.sort] || sorts.newest;
  const { page, limit, skip } = pagination(q, 12, 60);
  const [docs, total] = await Promise.all([
    Document.find(filter).select('-extractedText').sort(sort).skip(skip).limit(limit).populate(POPULATE),
    Document.countDocuments(filter),
  ]);
  res.json({ documents: docs.map(shape), page, limit, total, pages: Math.ceil(total / limit) || 1 });
});

async function findOwned(req, select = '-extractedText') {
  const doc = await Document.findOne({ _id: assertId(req.params.id), userId: req.user._id }).select(select);
  if (!doc) throw new AppError('Document not found', 404); // same 404 whether missing or someone else's
  return doc;
}

exports.get = asyncHandler(async (req, res) => {
  const doc = await Document.findOne({ _id: assertId(req.params.id), userId: req.user._id }).select('-extractedText').populate(POPULATE);
  if (!doc) throw new AppError('Document not found', 404);
  logActivity(req.user._id, doc._id, 'viewed');
  res.json({ document: shape(doc) });
});

exports.update = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const doc = await findOwned(req);
  const b = req.body;
  let action = 'updated';
  if (b.originalName !== undefined) {
    const name = cleanStr(b.originalName, 200);
    if (!name) throw new AppError('Name cannot be empty', 400);
    doc.originalName = name;
  }
  if (b.folderId !== undefined) {
    const next = await ownedRef(Folder, userId, b.folderId, 'Folder');
    if (String(next || '') !== String(doc.folderId || '')) action = 'moved';
    doc.folderId = next;
  }
  if (b.categoryId !== undefined) doc.categoryId = await ownedRef(Category, userId, b.categoryId, 'Category');
  if (b.tags !== undefined) doc.tags = await resolveTags(userId, b.tags);
  if (b.expiryDate !== undefined) doc.expiryDate = parseDate(b.expiryDate, 'expiry date');
  if (b.isFavourite !== undefined) {
    doc.isFavourite = bool(b.isFavourite);
    action = doc.isFavourite ? 'favourited' : 'unfavourited';
  }
  await doc.save();
  logActivity(userId, doc._id, action);
  const populated = await Document.findById(doc._id).select('-extractedText').populate(POPULATE);
  res.json({ document: shape(populated) });
});

exports.toggleFavourite = asyncHandler(async (req, res) => {
  const doc = await findOwned(req);
  doc.isFavourite = !doc.isFavourite;
  await doc.save();
  logActivity(req.user._id, doc._id, doc.isFavourite ? 'favourited' : 'unfavourited');
  res.json({ isFavourite: doc.isFavourite });
});

// Authenticated, owner-only file streaming. Files are never reachable via a public URL.
exports.file = asyncHandler(async (req, res) => {
  const doc = await findOwned(req, 'originalName fileType filePath fileSize userId');
  const download = bool(req.query.download);
  if (download) logActivity(req.user._id, doc._id, 'downloaded');
  res.set({
    'Content-Type': doc.fileType,
    'Content-Length': doc.fileSize,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  const stream = storage.createReadStream(doc.filePath);
  stream.on('error', () => { if (!res.headersSent) res.status(404).json({ message: 'File missing from storage' }); else res.destroy(); });
  stream.pipe(res);
});

exports.activity = asyncHandler(async (req, res) => {
  const doc = await findOwned(req, '_id');
  const items = await DocumentActivity.find({ userId: req.user._id, documentId: doc._id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ activity: items });
});

exports.remove = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const doc = await findOwned(req, 'filePath userId');
  await storage.remove(doc.filePath);
  await Promise.all([
    ExtractedText.deleteOne({ documentId: doc._id }),
    DocumentActivity.deleteMany({ documentId: doc._id, userId }),
    Reminder.deleteMany({ documentId: doc._id, userId }),
    Notification.deleteMany({ documentId: doc._id, userId }),
    doc.deleteOne(),
  ]);
  res.json({ message: 'Document deleted' });
});

exports.shape = shape;
exports.POPULATE = POPULATE;
exports.isValidId = isValidId;
