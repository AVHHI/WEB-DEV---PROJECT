const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fsp = require('fs/promises');
const config = require('../config/env');
const storage = require('../services/storage');
const { AppError } = require('../utils/helpers');

const ALLOWED = {
  '.pdf': ['application/pdf'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'], '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.txt': ['text/plain'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

const diskStorage = multer.diskStorage({
  destination: (req, _file, cb) => cb(null, storage.userDir(req.user._id)),
  filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase()),
});

const uploader = multer({
  storage: diskStorage,
  limits: { fileSize: config.maxFileSizeMB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED[ext] || !ALLOWED[ext].includes(file.mimetype)) {
      return cb(new AppError(`File type not allowed. Allowed: ${Object.keys(ALLOWED).join(', ')}`, 415));
    }
    cb(null, true);
  },
}).single('file');

// Magic-number check so a renamed executable can't masquerade as a PDF/image.
const SIGNATURES = {
  '.pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  '.png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  '.jpg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  '.webp': (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  '.docx': (b) => b[0] === 0x50 && b[1] === 0x4b,
  '.txt': (b) => !b.includes(0), // no binary NUL bytes
};

async function verifySignature(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  const fh = await fsp.open(file.path, 'r');
  try {
    const buf = Buffer.alloc(512);
    const { bytesRead } = await fh.read(buf, 0, 512, 0);
    if (bytesRead === 0 || !SIGNATURES[ext](buf.subarray(0, bytesRead))) throw new AppError('File content does not match its extension', 415);
  } finally {
    await fh.close();
  }
}

module.exports = (req, res, next) => {
  uploader(req, res, async (err) => {
    if (err) return next(err);
    if (!req.file) return next(new AppError('No file uploaded (multipart field name must be "file")', 400));
    try { await verifySignature(req.file); next(); } catch (e) { await storage.remove(req.file.path).catch(() => {}); next(e); }
  });
};
module.exports.ALLOWED = ALLOWED;
