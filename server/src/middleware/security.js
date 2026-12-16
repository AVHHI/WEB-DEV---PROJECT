// Strips MongoDB operator injection ($where, $ne, dotted paths) from user input.
function strip(obj) {
  if (Array.isArray(obj)) return obj.map(strip);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = strip(v);
    }
    return out;
  }
  return obj;
}
const sanitize = (req, _res, next) => {
  if (req.body) req.body = strip(req.body);
  if (req.query) req.query = strip(req.query);
  if (req.params) req.params = strip(req.params);
  next();
};

// Minimal in-memory rate limiter (use Redis-backed limiter when running multiple instances)
function rateLimit({ windowMs = 15 * 60 * 1000, max = 20 } = {}) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    const entry = hits.get(key) && hits.get(key).reset > now ? hits.get(key) : { count: 0, reset: now + windowMs };
    entry.count += 1;
    hits.set(key, entry);
    if (entry.count > max) {
      res.set('Retry-After', Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ message: 'Too many attempts, please try again later' });
    }
    next();
  };
}

module.exports = { sanitize, strip, rateLimit };
