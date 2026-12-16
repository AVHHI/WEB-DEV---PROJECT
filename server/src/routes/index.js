const router = require('express').Router();
const auth = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');
const upload = require('../middleware/upload');
const c = {
  auth: require('../controllers/authController'),
  user: require('../controllers/userController'),
  doc: require('../controllers/documentController'),
  folder: require('../controllers/folderController'),
  cat: require('../controllers/categoryController'),
  tag: require('../controllers/tagController'),
  search: require('../controllers/searchController'),
  ocr: require('../controllers/ocrController'),
  rem: require('../controllers/reminderController'),
  note: require('../controllers/notificationController'),
  dash: require('../controllers/dashboardController'),
};

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Authentication (public)
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
router.post('/auth/register', authLimiter, c.auth.register);
router.post('/auth/login', authLimiter, c.auth.login);

// Everything below requires a valid JWT
router.use(auth);
router.get('/auth/me', c.auth.me);

router.route('/users/me').get(c.user.getProfile).put(c.user.updateProfile);

router.get('/dashboard/stats', c.dash.stats);
router.get('/search', c.search.search);

router.route('/documents').get(c.doc.list).post(upload, c.doc.upload);
router.route('/documents/:id').get(c.doc.get).patch(c.doc.update).delete(c.doc.remove);
router.patch('/documents/:id/favourite', c.doc.toggleFavourite);
router.get('/documents/:id/file', c.doc.file);
router.get('/documents/:id/activity', c.doc.activity);

router.get('/ocr/:documentId', c.ocr.get);
router.post('/ocr/:documentId/run', c.ocr.run);
router.put('/ocr/:documentId/text', c.ocr.saveText);

router.route('/folders').get(c.folder.list).post(c.folder.create);
router.route('/folders/:id').put(c.folder.update).delete(c.folder.remove);
router.route('/categories').get(c.cat.list).post(c.cat.create);
router.route('/categories/:id').put(c.cat.update).delete(c.cat.remove);
router.route('/tags').get(c.tag.list).post(c.tag.create);
router.route('/tags/:id').put(c.tag.update).delete(c.tag.remove);

router.route('/reminders').get(c.rem.list).post(c.rem.create);
router.route('/reminders/:id').put(c.rem.update).delete(c.rem.remove);

router.get('/notifications', c.note.list);
router.get('/notifications/unread-count', c.note.unreadCount);
router.patch('/notifications/read-all', c.note.markAllRead);
router.delete('/notifications', c.note.clearAll);
router.patch('/notifications/:id/read', c.note.markRead);
router.delete('/notifications/:id', c.note.remove);

module.exports = router;
