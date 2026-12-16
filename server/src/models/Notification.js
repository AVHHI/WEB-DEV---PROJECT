const mongoose = require('mongoose');
const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['reminder', 'expiry', 'ocr', 'system'], default: 'system' },
    title: { type: String, required: true, maxlength: 160 },
    message: { type: String, default: '', maxlength: 500 },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
    reminderId: { type: Schema.Types.ObjectId, ref: 'Reminder', default: null },
    read: { type: Boolean, default: false },
    dedupeKey: { type: String }, // prevents duplicate auto-notifications
  },
  { timestamps: true }
);
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Notification', notificationSchema);
