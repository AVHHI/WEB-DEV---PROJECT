const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const config = require('./config/env');
const routes = require('./routes');
const { sanitize } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// The React client is loaded from CDNs and compiled in the browser (Babel), hence 'unsafe-eval' / 'unsafe-inline'.
// For production, precompile the JSX and tighten script-src (see README).
const CDNS = ['https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'];
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'", ...CDNS],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:', 'blob:'],
      'worker-src': ["'self'", 'blob:', ...CDNS],
      'connect-src': ["'self'", ...CDNS],
      'object-src': ["'none'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': null,
    },
  },
}));
if (config.clientOrigin.length) app.use(cors({ origin: config.clientOrigin, credentials: false }));
app.use(express.json({ limit: '3mb' })); // PDF.js text posts can be large
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(sanitize);

app.use('/api', routes);
app.use('/api', notFound);

// Static client only. The private upload directory is NOT served.
app.use(express.static(config.clientDir, { index: 'index.html', maxAge: 0 }));
app.get('*', (_req, res) => res.sendFile(path.join(config.clientDir, 'index.html')));

app.use(errorHandler);
module.exports = app;
