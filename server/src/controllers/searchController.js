const { Document, Tag, Category } = require('../models');
const { asyncHandler, escapeRegex, cleanStr } = require('../utils/helpers');
const { shape, POPULATE } = require('./documentController');

function snippet(text, q) {
  if (!text) return '';
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return '';
  const start = Math.max(0, i - 60);
  return (start > 0 ? '…' : '') + text.slice(start, i + q.length + 100).replace(/\s+/g, ' ') + '…';
}

// Searches file names, OCR/extracted text (MongoDB text index), tag names and category names. Always scoped to the user.
exports.search = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const q = cleanStr(req.query.q, 100);
  if (q.length < 2) return res.json({ query: q, results: [], total: 0 });
  const rx = new RegExp(escapeRegex(q), 'i');
  const [tags, cats] = await Promise.all([Tag.find({ userId, name: rx }).select('_id').lean(), Category.find({ userId, name: rx }).select('_id').lean()]);

  const [textHits, fieldHits] = await Promise.all([
    Document.find({ userId, $text: { $search: q } }, { score: { $meta: 'textScore' } }).sort({ score: { $meta: 'textScore' } }).limit(50).populate(POPULATE),
    Document.find({ userId, $or: [{ originalName: rx }, { extractedText: rx }, { tags: { $in: tags.map((t) => t._id) } }, { categoryId: { $in: cats.map((c) => c._id) } }] })
      .sort({ createdAt: -1 }).limit(50).populate(POPULATE),
  ]);
  const seen = new Set();
  const results = [];
  for (const d of [...textHits, ...fieldHits]) {
    if (seen.has(String(d._id))) continue;
    seen.add(String(d._id));
    const s = shape(d);
    s.snippet = snippet(d.extractedText, q);
    delete s.extractedText; delete s.score;
    results.push(s);
  }
  res.json({ query: q, results: results.slice(0, 50), total: results.length });
});
