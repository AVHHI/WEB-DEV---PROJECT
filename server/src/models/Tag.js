const mongoose = require('mongoose');

const tagSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: [true, 'Tag name is required'], trim: true, lowercase: true, minlength: 1, maxlength: 40 },
  },
  { timestamps: true }
);
tagSchema.index({ userId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Tag', tagSchema);
