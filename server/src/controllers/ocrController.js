const { Document, ExtractedText } = require('../models');
const ocr = require('../services/ocr');
const { AppError, asyncHandler, assertId } = require('../utils/helpers');

async function owned(req) {
  const doc = await Document.findOne({ _id: assertId(req.params.documentId, 'documentId'), userId: req.user._id }).select('-extractedText');
  if (!doc) throw new AppError('Document not found', 404);
  return doc;
}

// GET /api/ocr/:documentId  -> status + extracted text
exports.get = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  const et = await ExtractedText.findOne({ documentId: doc._id, userId: req.user._id }).lean();
  res.json({ status: doc.ocrStatus, text: et ? et.text : '', engine: et ? et.engine : null, confidence: et ? et.confidence : null, wordCount: et ? et.wordCount : 0, updatedAt: et ? et.updatedAt : null });
});

// POST /api/ocr/:documentId/run -> (re)run server-side extraction (Tesseract.js for images, direct read for .txt)
exports.run = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  if (doc.ocrStatus === 'processing') throw new AppError('OCR is already running for this document', 409);
  if (doc.fileType === 'application/pdf') throw new AppError('PDF text is extracted in the browser with PDF.js; use the "Extract text" button', 400);
  if (!ocr.IMAGE_TYPES.has(doc.fileType) && doc.fileType !== 'text/plain') throw new AppError('This file type does not support text extraction', 400);
  await Document.updateOne({ _id: doc._id }, { ocrStatus: 'pending' });
  setImmediate(() => ocr.processDocument(doc));
  res.status(202).json({ message: 'OCR started', status: 'pending' });
});

// PUT /api/ocr/:documentId/text -> save text extracted client-side (PDF.js) or edited manually
exports.saveText = asyncHandler(async (req, res) => {
  const doc = await owned(req);
  const { text, engine } = req.body;
  if (typeof text !== 'string') throw new AppError('"text" must be a string', 400);
  if (text.length > 2000000) throw new AppError('Text is too large', 413);
  const eng = ['pdf.js', 'manual'].includes(engine) ? engine : 'manual';
  const r = await ocr.saveText(doc, { text, engine: eng, language: 'n/a' });
  res.json({ status: r.status, wordCount: r.words, message: r.status === 'completed' ? 'Text saved' : 'No text found (scanned PDFs have no text layer; upload page images for OCR)' });
});
