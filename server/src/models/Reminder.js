const mongoose = require('mongoose');
const { Schema } = mongoose;

const reminderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', default: null },
    title: { type: String, required: [true, 'Reminder title is required'], trim: true, minlength: 1, maxlength: 120 },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    remindAt: { type: Date, required: [true, 'Reminder date is required'] },
    notified: { type: Boolean, default: false },
    notifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
reminderSchema.index({ userId: 1, remindAt: 1 });
reminderSchema.index({ notified: 1, remindAt: 1 }); // used by the background job

module.exports = mongoose.model('Reminder', reminderSchema);
