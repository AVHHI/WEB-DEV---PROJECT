const path = require('path');
const config = require('../config/env');
const storage = require('./storage');
const { Document, ExtractedText, DocumentActivity, Notification } = require('../models');

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_CHARS = 500000;

async function recognizeImage(absPath) {
  const { createWorker } = require('tesseract.js'); // lazy-load: heavy module
  const worker = await createWorker(config.ocrLang);
  try {
    const { data } = await worker.recognize(absPath);
    return { text: data.text || '', confidence: Number.isFinite(data.confidence) ? data.confidence : null };
  } finally {
    await worker.terminate();
  }
}

// Persists text in extracted_text collection AND on the document (for searching).
async function saveText(doc, { text, engine, confidence = null, language = config.ocrLang }) {
  const clean = String(text || '').replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, MAX_CHARS);
  const words = clean ? clean.split(/\s+/).length : 0;
  await ExtractedText.findOneAndUpdate(
    { documentId: doc._id },
    { userId: doc.userId, documentId: doc._id, text: clean, engine, confidence, language, wordCount: words },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  );
  const status = clean ? 'completed' : 'failed';
  await Document.updateOne({ _id: doc._id, userId: doc.userId }, { extractedText: clean, ocrStatus: status });
  await DocumentActivity.create({ userId: doc.userId, documentId: doc._id, action: clean ? 'ocr_completed' : 'ocr_failed', meta: { engine, words } });
  return { status, words };
}

async function fail(doc, reason) {
  await Document.updateOne({ _id: doc._id }, { ocrStatus: 'failed' });
  await DocumentActivity.create({ userId: doc.userId, documentId: doc._id, action: 'ocr_failed', meta: { reason } }).catch(() => {});
  await Notification.create({ userId: doc.userId, type: 'ocr', title: 'Text extraction failed', message: `${doc.originalName}: ${reason}`, documentId: doc._id }).catch(() => {});
}

// Runs OCR according to file type. PDFs are extracted in the browser with PDF.js (client posts text to /api/ocr/:id/text).
async function processDocument(doc) {
  try {
    if (IMAGE_TYPES.has(doc.fileType)) {
      await Document.updateOne({ _id: doc._id }, { ocrStatus: 'processing' });
      const { text, confidence } = await recognizeImage(storage.abs(doc.filePath));
      const r = await saveText(doc, { text, engine: 'tesseract.js', confidence });
      if (r.status === 'completed') {
        await Notification.create({ userId: doc.userId, type: 'ocr', title: 'Text extracted', message: `${doc.originalName}: ${r.words} words recognised`, documentId: doc._id }).catch(() => {});
      } else await fail(doc, 'No readable text found');
    } else if (doc.fileType === 'text/plain') {
      const text = (await storage.read(doc.filePath)).toString('utf8');
      await saveText(doc, { text, engine: 'plain-text', language: 'n/a' });
    } else {
      // PDF (text layer extracted client-side with PDF.js) and DOCX: nothing to do server-side.
      await Document.updateOne({ _id: doc._id }, { ocrStatus: 'skipped' });
    }
  } catch (err) {
    console.error('OCR error:', err.message);
    await fail(doc, 'OCR engine error');
  }
}

module.exports = { processDocument, saveText, IMAGE_TYPES, path };
