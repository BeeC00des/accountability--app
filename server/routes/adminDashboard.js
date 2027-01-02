const express = require('express');
const jwt = require('jsonwebtoken');
const { body, param, query } = require('express-validator');
const User = require('../models/User');
const Reminder = require('../models/Reminder');
const PageView = require('../models/PageView');
const Order = require('../models/Order');
const { protect } = require('../middleware/auth');
const { handleValidation } = require('../utils/validate');
const { sendMail, escape, emailConfigured, checkEmail } = require('../services/mailer');

/* Admin dashboard: traffic, members, store orders and app-update announcements. */
const router = express.Router();

const UNSUBSCRIBE = 'unsubscribe-updates';
const apiBase = () => (process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');
const siteBase = () => (process.env.PUBLIC_SITE_URL || (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0]).trim().replace(/\/+$/, '');
const unsubscribeLink = userId => `${apiBase()}/api/admin/unsubscribe?token=${encodeURIComponent(jwt.sign({ purpose: UNSUBSCRIBE, uid: String(userId) }, process.env.JWT_SECRET))}`;
const page = (title, text) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f4f1;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#111}main{max-width:440px;margin:24px;padding:32px;border-radius:24px;background:#fff;box-shadow:0 8px 30px rgb(0 0 0/.08);text-align:center}h1{margin:0 0 8px;font-size:24px}p{margin:0;color:#555}</style></head>
<body><main><h1>${escape(title)}</h1><p>${escape(text)}</p></main></body></html>`;

// GET /api/admin/unsubscribe?token=… (public, from the email footer) - turns off update emails for that one account
router.get('/unsubscribe', async (req, res) => {
  try {
    const payload = jwt.verify(String(req.query.token || ''), process.env.JWT_SECRET);
    if (payload.purpose !== UNSUBSCRIBE) throw new Error('wrong purpose');
    await User.updateOne({ _id: payload.uid }, { emailUpdates: false });
    res.send(page('You’re unsubscribed', 'You won’t get keeptab update emails any more. Daily reminders are not affected. You can turn updates back on in your profile.'));
  } catch {
    res.status(400).send(page('Link not valid', 'This unsubscribe link is broken. You can turn off update emails in your keeptab profile.'));
  }
});

const requireAdmin = (req, res, next) => (req.user?.isAdmin() ? next() : res.status(403).json({ message: 'Admins only.' }));
router.use(protect, requireAdmin);

const dayKey = date => date.toISOString().slice(0, 10);

// GET /api/admin/dashboard?days=7|30|90 - Traffic, pages, devices, referrers, members and store
router.get('/dashboard', [query('days').optional().isIn(['7', '30', '90']), handleValidation], async (req, res) => {
  try {
    const days = Number(req.query.days || 30);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    since.setUTCHours(0, 0, 0, 0);
    const previousSince = new Date(since.getTime() - days * 24 * 60 * 60 * 1000);
    const match = { createdAt: { $gte: since } };

    const [totals, previousTotals, daily, pages, devices, referrers, members, newMembers, activeMembers, updatesOn, orders, revenue] = await Promise.all([
      PageView.aggregate([{ $match: match }, { $group: { _id: null, views: { $sum: 1 }, sessions: { $addToSet: '$sessionId' }, visitors: { $addToSet: '$visitorId' }, time: { $sum: '$duration' } } }]),
      PageView.aggregate([{ $match: { createdAt: { $gte: previousSince, $lt: since } } }, { $group: { _id: null, views: { $sum: 1 }, sessions: { $addToSet: '$sessionId' } } }]),
      PageView.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, views: { $sum: 1 }, sessions: { $addToSet: '$sessionId' } } }, { $sort: { _id: 1 } }]),
      PageView.aggregate([{ $match: match }, { $group: { _id: '$path', views: { $sum: 1 }, time: { $sum: '$duration' }, timed: { $sum: { $cond: [{ $gt: ['$duration', 0] }, 1, 0] } }, visitors: { $addToSet: '$sessionId' } } }, { $sort: { views: -1 } }, { $limit: 25 }]),
      PageView.aggregate([{ $match: match }, { $group: { _id: '$device', views: { $sum: 1 } } }]),
      PageView.aggregate([{ $match: { ...match, referrer: { $ne: '' } } }, { $group: { _id: '$referrer', views: { $sum: 1 } } }, { $sort: { views: -1 } }, { $limit: 8 }]),
      User.countDocuments({}),
      User.countDocuments({ createdAt: { $gte: since } }),
      User.countDocuments({ lastCheckIn: { $gte: since } }),
      User.countDocuments({ emailUpdates: { $ne: false } }),
      Order.find({}).sort({ createdAt: -1 }).limit(20).lean(),
      Order.aggregate([{ $match: { status: { $in: ['paid', 'shipped', 'delivered'] }, paidAt: { $gte: since } } }, { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } }])
    ]);

    const total = totals[0] || { views: 0, sessions: [], visitors: [], time: 0 };
    const before = previousTotals[0] || { views: 0, sessions: [] };
    const byDay = new Map(daily.map(row => [row._id, row]));
    const series = [];
    for (let cursor = new Date(since); cursor <= new Date(); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const key = dayKey(cursor);
      const row = byDay.get(key);
      series.push({ date: key, visits: row ? row.sessions.length : 0, views: row ? row.views : 0 });
    }
    res.json({
      days,
      traffic: {
        visits: total.sessions.length,
        visitsBefore: before.sessions.length,
        views: total.views,
        viewsBefore: before.views,
        visitors: total.visitors.filter(Boolean).length,
        avgVisitSeconds: total.sessions.length ? Math.round(total.time / total.sessions.length) : 0,
        series
      },
      pages: pages.map(row => ({ path: row._id, views: row.views, visits: row.visitors.length, totalSeconds: row.time, avgSeconds: row.timed ? Math.round(row.time / row.timed) : 0 })),
      devices: devices.map(row => ({ device: row._id, views: row.views })).sort((a, b) => b.views - a.views),
      referrers: referrers.map(row => ({ host: row._id, views: row.views })),
      members: { total: members, new: newMembers, active: activeMembers, updatesOn },
      store: {
        revenue: revenue[0]?.total || 0,
        paidOrders: revenue[0]?.count || 0,
        orders: orders.map(order => ({ _id: order._id, status: order.status, total: order.total, items: order.items.map(item => `${item.qty} × ${item.name}`), customer: order.customer, createdAt: order.createdAt, paidAt: order.paidAt }))
      },
      email: { configured: emailConfigured() }
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({ message: 'Could not load the dashboard.' });
  }
});

// PATCH /api/admin/orders/:id { status: shipped | delivered }
router.patch('/orders/:id', [param('id').isMongoId(), body('status').isIn(['shipped', 'delivered']), handleValidation], async (req, res) => {
  const order = await Order.findOneAndUpdate({ _id: req.params.id, status: { $in: ['paid', 'shipped', 'delivered'] } }, { status: req.body.status }, { new: true });
  if (!order) return res.status(404).json({ message: 'Only paid orders can be marked shipped or delivered.' });
  return res.json({ order: { _id: order._id, status: order.status } });
});

// Turns web addresses in already-escaped text into links (https://…, http://… or www.…).
const linkify = html => html.replace(/\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)'"\]])/gi, url => {
  const href = /^www\./i.test(url) ? `https://${url}` : url;
  return `<a href="${href}" style="color:#111;font-weight:600;text-decoration:underline">${url}</a>`;
});

// GET /api/admin/email-status - Is sending email working? Checks the login; sends nothing.
router.get('/email-status', async (req, res) => res.json(await checkEmail()));

const updateEmail = ({ name, subject, message, link, unsubscribe }) => {
  const paragraphs = message.split(/\n{2,}/).map(part => `<p style="margin:0 0 14px">${linkify(escape(part)).replace(/\n/g, '<br>')}</p>`).join('');
  return {
    text: `Welcome, ${name}!\n\n${message}\n\n${link ? `${link}\n\n` : ''}— keeptab\n\nDon't want update emails? Unsubscribe: ${unsubscribe}`,
    html: `<div style="font:15px/1.55 -apple-system,Segoe UI,sans-serif;color:#111;max-width:560px;margin:0 auto">
      <p style="margin:0 0 18px;font-weight:700;font-size:18px">keep<span style="color:#7c6ff0">tab</span></p>
      <h2 style="margin:0 0 14px;font-size:22px">${escape(subject)}</h2>
      <p style="margin:0 0 14px">Welcome, ${escape(name)}!</p>${paragraphs}
      ${link ? `<p style="margin:18px 0 24px"><a href="${escape(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">Open keeptab</a></p>` : ''}
      <p style="margin:28px 0 0;color:#888;font-size:12px">You're getting this because you have a keeptab account. <a href="${escape(unsubscribe)}" style="color:#888">Unsubscribe from updates</a></p></div>`
  };
};

// POST /api/admin/broadcast { subject, message, email, app, test } - Announce an update by email and/or in-app + phone notification
router.post('/broadcast', [
  body('subject').trim().isLength({ min: 3, max: 120 }).withMessage('Add a subject (3–120 characters).'),
  body('message').trim().isLength({ min: 2, max: 5000 }).withMessage('Write a message.'),
  body('email').optional().isBoolean(),
  body('app').optional().isBoolean(),
  body('test').optional().isBoolean(),
  handleValidation
], async (req, res) => {
  const { subject, message, email = true, app = true, test = false } = req.body;
  if (!email && !app) return res.status(400).json({ message: 'Choose email, in-app or both.' });
  const link = `${siteBase()}/today`;
  const recipients = test ? [req.user] : await User.find({ emailUpdates: { $ne: false } }).select('name email');
  const appRecipients = test ? [req.user] : await User.find({}).select('_id');
  res.status(202).json({ queued: true, emails: email ? recipients.length : 0, inApp: app ? appRecipients.length : 0, test });

  // Send after replying so a long list doesn't time out the request.
  setImmediate(async () => {
    let sent = 0;
    if (email) {
      for (const person of recipients) {
        if (!person.email) continue;
        const content = updateEmail({ name: (person.name || 'there').split(' ')[0], subject, message, link, unsubscribe: unsubscribeLink(person._id) });
        // eslint-disable-next-line no-await-in-loop
        const result = await sendMail({ to: person.email, subject: test ? `[Test] ${subject}` : subject, ...content }).catch(() => ({ sent: false }));
        if (result?.sent) sent += 1;
        // eslint-disable-next-line no-await-in-loop
        await new Promise(resolve => setTimeout(resolve, 120)); // stay under the email provider's rate limit
      }
    }
    if (app) {
      // Each in-app message also sends a phone notification to devices that turned them on.
      const full = `📣 ${subject}: ${message.replace(/\s+/g, ' ')}`;
      const text = full.length > 300 ? `${full.slice(0, 297)}…` : full; // inbox messages are capped at 300 characters
      for (const person of appRecipients) {
        // eslint-disable-next-line no-await-in-loop
        await Reminder.create({ from: req.user._id, to: person._id, type: 'system', message: text }).catch(() => {});
      }
    }
    console.log(`Broadcast "${subject}": ${sent} emails sent, ${app ? appRecipients.length : 0} in-app${test ? ' (test)' : ''}`);
  });
  return undefined;
});

module.exports = router;
