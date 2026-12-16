const mongoose = require('mongoose');
const { Schema } = mongoose;

const documentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    storedFileName: { type: String, required: true },
    fileType: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 0 },
    // Storage REFERENCE relative to the private storage root (the file itself is NOT in MongoDB)
    filePath: { type: String, required: true },
    folderId: { type: Schema.Types.ObjectId, ref: 'Folder', default: null },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    tags: [{ type: Schema.Types.ObjectId, ref: 'Tag' }],
    extractedText: { type: String, default: '', maxlength: 500000 },
    isFavourite: { type: Boolean, default: false },
    expiryDate: { type: Date, default: null },
    ocrStatus: { type: String, enum: ['pending', 'processing', 'completed', 'failed', 'skipped'], default: 'pending' },
    fileHash: { type: String, required: true },
  },
  { timestamps: true }
);

// Frequently searched / filtered fields
documentSchema.index({ userId: 1, createdAt: -1 });
documentSchema.index({ userId: 1, folderId: 1 });
documentSchema.index({ userId: 1, categoryId: 1 });
documentSchema.index({ userId: 1, tags: 1 });
documentSchema.index({ userId: 1, isFavourite: 1 });
documentSchema.index({ userId: 1, expiryDate: 1 });
documentSchema.index({ userId: 1, fileHash: 1 }, { unique: true }); // duplicate prevention per user
documentSchema.index({ originalName: 'text', extractedText: 'text' }, { weights: { originalName: 5, extractedText: 1 }, name: 'doc_text' });

module.exports = mongoose.model('Document', documentSchema);
