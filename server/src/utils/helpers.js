const mongoose = require('mongoose');

class AppError extends Error {
  constructor(message, status = 400, details) {
    super(message);
    this.status = status;
    this.details = details;
    this.isOperational = true;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isValidId = (id) => typeof id === 'string' && mongoose.isValidObjectId(id) && String(new mongoose.Types.ObjectId(id)) === id;

function assertId(id, label = 'id') {
  if (!isValidId(id)) throw new AppError(`Invalid ${label}`, 400);
  return id;
}
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cleanStr = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

function parseDate(v, label = 'date') {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new AppError(`Invalid ${label}`, 400);
  return d;
}
const bool = (v) => v === true || v === 'true' || v === '1' || v === 'on';

function pagination(query, defLimit = 20, maxLimit = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defLimit));
  return { page, limit, skip: (page - 1) * limit };
}

module.exports = { AppError, asyncHandler, isValidId, assertId, escapeRegex, cleanStr, parseDate, bool, pagination };
