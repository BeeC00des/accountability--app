const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const PageView = require('../models/PageView');

/* First-party page analytics: a view when a page opens, its time on page when the visitor leaves. */
const router = express.Router();

const hits = new Map();
const limit = (req, res, next) => {
  const now = Date.now();
  const recent = (hits.get(req.ip) || []).filter(time => now - time < 60 * 1000);
  if (recent.length >= 120) return res.status(429).end();
  recent.push(now);
  hits.set(req.ip, recent);
  if (hits.size > 10000) hits.clear();
  next();
};

const userIdFrom = req => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try { return jwt.verify(header.slice(7), process.env.JWT_SECRET).id; } catch { return null; }
};

// Paths are grouped so /mentorship/<id> counts as one page; query strings are dropped.
const cleanPath = value => {
  const path = String(value || '/').split(/[?#]/)[0].slice(0, 200) || '/';
  return path.replace(/\/[a-f0-9]{24}(?=\/|$)/gi, '/:id').replace(/\/+$/, '') || '/';
};
const cleanId = value => (typeof value === 'string' && /^[a-z0-9-]{8,40}$/i.test(value) ? value : null);
const deviceOf = userAgent => (/ipad|tablet/i.test(userAgent) ? 'tablet' : /mobile|iphone|android/i.test(userAgent) ? 'mobile' : 'desktop');
const ownHosts = () => (process.env.CLIENT_URL || '').split(',').map(url => { try { return new URL(url.trim()).hostname.replace(/^www\./, ''); } catch { return ''; } });
const referrerHost = value => {
  try {
    const host = new URL(String(value)).hostname.replace(/^www\./, '');
    return ownHosts().includes(host) ? '' : host.slice(0, 120);
  } catch { return ''; }
};

// POST /api/analytics/view { path, sessionId, visitorId?, referrer? } -> { id }
router.post('/view', limit, async (req, res) => {
  const sessionId = cleanId(req.body?.sessionId);
  if (!sessionId) return res.status(400).end();
  try {
    const view = await PageView.create({
      path: cleanPath(req.body.path),
      sessionId,
      visitorId: cleanId(req.body.visitorId),
      user: userIdFrom(req),
      referrer: referrerHost(req.body.referrer),
      device: deviceOf(req.headers['user-agent'] || '')
    });
    res.status(201).json({ id: view._id });
  } catch {
    res.status(204).end();
  }
});

// POST /api/analytics/leave { id, duration } - sent with sendBeacon (text/plain) when the page is left or hidden
router.post('/leave', limit, express.text({ type: 'text/plain', limit: '2kb' }), async (req, res) => {
  let payload = req.body;
  if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { payload = {}; } }
  const seconds = Math.round(Number(payload?.duration));
  if (!mongoose.isValidObjectId(payload?.id) || !Number.isFinite(seconds) || seconds < 0) return res.status(204).end();
  await PageView.updateOne({ _id: payload.id, createdAt: { $gte: new Date(Date.now() - 6 * 60 * 60 * 1000) } }, { $max: { duration: Math.min(seconds, 4 * 60 * 60) } }).catch(() => {});
  return res.status(204).end();
});

module.exports = router;
