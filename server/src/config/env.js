const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const env = process.env.NODE_ENV || 'development';
const required = ['MONGO_URI', 'JWT_SECRET'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}\nCopy server/.env.example to server/.env and fill them in.`);
  process.exit(1);
}
if (env === 'production' && process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters in production.');
  process.exit(1);
}

const serverRoot = path.join(__dirname, '../..');
const uploadDir = path.resolve(serverRoot, process.env.UPLOAD_DIR || 'storage/uploads');

module.exports = {
  env,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 12,
  clientOrigin: (process.env.CLIENT_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
  uploadDir,
  maxFileSizeMB: Number(process.env.MAX_FILE_SIZE_MB) || 15,
  ocrLang: process.env.OCR_LANG || 'eng',
  reminderIntervalSeconds: Number(process.env.REMINDER_INTERVAL_SECONDS) || 60,
  clientDir: path.join(serverRoot, '../client'),
};
