const express = require('express');
const { body } = require('express-validator');
const { protect } = require('../middleware/auth');
const { handleValidation } = require('../utils/validate');
const User = require('../models/User');
const { configured, sendPush } = require('../services/push');

const router = express.Router();
const MAX_DEVICES = 10;

// GET /api/push/key - Public key the browser needs to subscribe (safe to share)
router.get('/key', (req, res) => {
  if (!configured()) return res.status(503).json({ message: 'Notifications aren’t set up on the server yet.' });
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

router.use(protect);

// POST /api/push/subscribe { subscription } - Turn notifications on for this device
router.post('/subscribe', [
  body('subscription.endpoint').isURL({ protocols: ['https'], require_tld: true }).withMessage('Invalid subscription.'),
  body('subscription.keys.p256dh').isString().isLength({ min: 20, max: 200 }),
  body('subscription.keys.auth').isString().isLength({ min: 8, max: 100 }),
  handleValidation
], async (req, res) => {
  const { endpoint, keys } = req.body.subscription;
  const device = { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, userAgent: String(req.get('user-agent') || '').slice(0, 200), createdAt: new Date() };
  const user = await User.findById(req.user._id).select('+pushSubscriptions');
  const others = (user.pushSubscriptions || []).filter(item => item.endpoint !== endpoint);
  user.pushSubscriptions = [...others, device].slice(-MAX_DEVICES); // newest devices kept
  await user.save();
  res.status(201).json({ ok: true, devices: user.pushSubscriptions.length });
});

// POST /api/push/unsubscribe { endpoint } - Turn notifications off for this device
router.post('/unsubscribe', [body('endpoint').isString().isLength({ max: 1000 }), handleValidation], async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $pull: { pushSubscriptions: { endpoint: req.body.endpoint } } });
  res.json({ ok: true });
});

// POST /api/push/test - Send a test notification to every device of mine
router.post('/test', async (req, res) => {
  const sent = await sendPush(req.user._id, { title: 'Notifications are on 🎉', body: 'This is how your daily reminders will look.', url: '/today', tag: 'test' });
  if (!sent) return res.status(404).json({ message: 'No device is set up for notifications yet. Turn them on first.' });
  res.json({ sent });
});

module.exports = router;
