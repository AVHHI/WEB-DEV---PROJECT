const mongoose = require('mongoose');
const { Schema } = mongoose;

// Collection name: extracted_text
const extractedTextSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true, unique: true },
    text: { type: String, default: '', maxlength: 500000 },
    engine: { type: String, enum: ['tesseract.js', 'pdf.js', 'plain-text', 'manual'], required: true },
    language: { type: String, default: 'eng' },
    confidence: { type: Number, min: 0, max: 100, default: null },
    wordCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'extracted_text' }
);

module.exports = mongoose.model('ExtractedText', extractedTextSchema);
