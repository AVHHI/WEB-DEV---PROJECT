const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: [true, 'Category name is required'], trim: true, minlength: 1, maxlength: 60 },
    color: { type: String, default: '#22d3ee', match: [/^#[0-9a-fA-F]{6}$/, 'Color must be a hex value like #22d3ee'] },
  },
  { timestamps: true }
);
categorySchema.index({ userId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);
