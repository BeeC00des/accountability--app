const mongoose = require('mongoose');

/** A member's own mentor, career coach or accountability buddy (invited by email), working on one shared goal. */
const reviewSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['on_track', 'needs_attention', 'ahead'], required: true },
  note: { type: String, trim: true, maxlength: 1000, default: '' }
}, { timestamps: true });

const mentorshipSchema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  // Who they invited: mentor, career coach or accountability buddy (all work the same way).
  role: { type: String, enum: ['mentor', 'career_coach', 'accountability_buddy'], default: 'mentor' },
  mentorEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  mentor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  goal: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true },
  status: { type: String, enum: ['invited', 'active', 'ended'], default: 'invited', index: true },
  inviteTokenHash: { type: String, select: false },
  inviteExpires: { type: Date, select: false },
  acceptedAt: Date,
  reviews: [reviewSchema]
}, { timestamps: true });

module.exports = mongoose.model('Mentorship', mentorshipSchema);
