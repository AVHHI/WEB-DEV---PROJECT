const mongoose = require('mongoose');
const { Schema } = mongoose;

// Collection name: document_activity
const activitySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    action: {
      type: String, required: true,
      enum: ['uploaded', 'viewed', 'downloaded', 'updated', 'moved', 'favourited', 'unfavourited', 'ocr_completed', 'ocr_failed', 'reminder_added'],
    },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'document_activity' }
);
activitySchema.index({ userId: 1, documentId: 1, createdAt: -1 });

module.exports = mongoose.model('DocumentActivity', activitySchema);
