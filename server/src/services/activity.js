const { DocumentActivity } = require('../models');
// Activity logging must never break the main request.
module.exports = async function logActivity(userId, documentId, action, meta = {}) {
  try { await DocumentActivity.create({ userId, documentId, action, meta }); } catch (e) { console.error('activity log failed:', e.message); }
};
