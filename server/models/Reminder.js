const mongoose = require('mongoose');

const reminderSchema = new mongoose.Schema({
  from: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  to: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  goal: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Goal'
  },
  message: {
    type: String,
    trim: true,
    maxlength: [300, 'Message cannot exceed 300 characters'],
    default: "Hey! Don't forget to check in on your goals today 💪"
  },
  type: {
    type: String,
    enum: ['manual', 'automated', 'encouragement', 'challenge', 'system'],
    default: 'manual'
  },
  isRead: {
    type: Boolean,
    default: false
  },
  scheduledFor: {
    type: Date
  },
  reminderKey: {
    type: String,
    unique: true,
    sparse: true
  }
}, {
  timestamps: true
});

reminderSchema.index({ to: 1, createdAt: -1 });
reminderSchema.index({ from: 1, to: 1, createdAt: -1 });

// Every new inbox message (daily reminder, nudge, cheer, challenge, system note) also goes to the phone.
reminderSchema.post('save', function pushOnCreate(doc) {
  if (!doc.$locals?.wasNew) return;
  // Required lazily: the push service loads User, which must not load before this model is registered.
  require('../services/push').pushForReminder(doc).catch(error => console.error('Push send failed:', error.message));
});
reminderSchema.pre('save', function markNew(next) { this.$locals.wasNew = this.isNew; next(); });

module.exports = mongoose.model('Reminder', reminderSchema);
