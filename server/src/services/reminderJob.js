const { Reminder, Notification, Document } = require('../models');

let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const now = new Date();
    // 1) due reminders -> notifications
    const due = await Reminder.find({ notified: false, remindAt: { $lte: now } }).limit(200).populate('documentId', 'originalName');
    for (const r of due) {
      await Notification.create({
        userId: r.userId, type: 'reminder', title: r.title,
        message: r.note || (r.documentId ? `Reminder for "${r.documentId.originalName}"` : 'Reminder is due'),
        documentId: r.documentId ? r.documentId._id : null, reminderId: r._id, dedupeKey: `reminder:${r._id}`,
      }).catch((e) => { if (e.code !== 11000) throw e; });
      r.notified = true; r.notifiedAt = now; await r.save();
    }
    // 2) documents expiring within 7 days (or already expired) -> one notification per document + expiry date
    const soon = new Date(now.getTime() + 7 * 864e5);
    const docs = await Document.find({ expiryDate: { $ne: null, $lte: soon } }).select('userId originalName expiryDate').limit(500);
    for (const d of docs) {
      const expired = d.expiryDate < now;
      await Notification.create({
        userId: d.userId, type: 'expiry', documentId: d._id,
        title: expired ? 'Document expired' : 'Document expiring soon',
        message: `${d.originalName} ${expired ? 'expired' : 'expires'} on ${d.expiryDate.toISOString().slice(0, 10)}`,
        dedupeKey: `expiry:${d._id}:${d.expiryDate.toISOString().slice(0, 10)}`,
      }).catch((e) => { if (e.code !== 11000) throw e; });
    }
  } catch (e) {
    console.error('reminder job error:', e.message);
  } finally { running = false; }
}

module.exports = {
  tick,
  start(seconds = 60) { if (!timer) { tick(); timer = setInterval(tick, seconds * 1000); timer.unref(); } },
  stop() { if (timer) clearInterval(timer); timer = null; },
};
