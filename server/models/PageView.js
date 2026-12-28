const mongoose = require('mongoose');

/**
 * One page view, first-party only (no third-party trackers). visitorId is a random id kept on the
 * device only if the visitor allows analytics; views are deleted automatically after 180 days.
 */
const pageViewSchema = new mongoose.Schema({
  path: { type: String, required: true, maxlength: 200, index: true },
  visitorId: { type: String, maxlength: 40, default: null, index: true },
  sessionId: { type: String, maxlength: 40, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  referrer: { type: String, maxlength: 120, default: '' },
  device: { type: String, enum: ['mobile', 'tablet', 'desktop'], default: 'desktop' },
  duration: { type: Number, default: 0, min: 0, max: 4 * 60 * 60 }, // seconds on the page
  createdAt: { type: Date, default: Date.now }
});
pageViewSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

module.exports = mongoose.model('PageView', pageViewSchema);
