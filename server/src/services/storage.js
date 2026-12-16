// Storage abstraction. Local private disk now; implement the same interface for S3/GCS later.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const config = require('../config/env');

class LocalStorage {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(root, { recursive: true });
  }
  // Resolve a stored reference to an absolute path, refusing path traversal.
  abs(ref) {
    const full = path.resolve(this.root, ref);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) throw new Error('Invalid storage path');
    return full;
  }
  userDir(userId) {
    const dir = this.abs(String(userId));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }
  ref(userId, storedName) { return `${userId}/${storedName}`; }
  createReadStream(ref) { return fs.createReadStream(this.abs(ref)); }
  async read(ref) { return fsp.readFile(this.abs(ref)); }
  async remove(refOrAbs) {
    const full = path.isAbsolute(refOrAbs) ? refOrAbs : this.abs(refOrAbs);
    if (!full.startsWith(this.root + path.sep)) return;
    await fsp.unlink(full).catch((e) => { if (e.code !== 'ENOENT') throw e; });
  }
  hash(absPath) {
    return new Promise((resolve, reject) => {
      const h = crypto.createHash('sha256');
      fs.createReadStream(absPath).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
    });
  }
}

module.exports = new LocalStorage(config.uploadDir);
