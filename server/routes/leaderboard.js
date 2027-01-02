const express = require('express');
const { query } = require('express-validator');
const Activity = require('../models/Activity');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const { handleValidation } = require('../utils/validate');
const { getLocalDateKey } = require('../utils/timezone');
const { shiftKey } = require('../services/activity');
const jwt = require('jsonwebtoken');
const { REWARD_TIERS, RACE_PRIZES, rewardFor } = require('../utils/rewards');
const bus = require('../services/liveBus');

/** Public pages: a valid token adds "you" to the board, but none is needed. */
const optionalUserId = req => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try { return String(jwt.verify(header.slice(7), process.env.JWT_SECRET).id); } catch { return null; }
};

const router = express.Router();

const rangeStart = (range, timezone) => {
  const today = getLocalDateKey(new Date(), timezone);
  if (range === 'week') {
    const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
    return shiftKey(today, -weekday);
  }
  if (range === 'month') return `${today.slice(0, 8)}01`;
  return '0000-00-00';
};

// GET /api/leaderboard?range=week|month|all - You and your friends ranked by XP
router.get('/', protect, [query('range').optional().isIn(['week', 'month', 'all']), handleValidation], async (req, res) => {
  try {
    const range = req.query.range || 'week';
    const me = await User.findById(req.user._id).select('friends');
    const ids = [req.user._id, ...me.friends];
    const from = rangeStart(range, req.user.timezone || 'UTC');

    const [totals, people] = await Promise.all([
      Activity.aggregate([
        { $match: { user: { $in: ids }, dateKey: { $gte: from } } },
        { $group: { _id: '$user', xp: { $sum: '$points' }, checkins: { $sum: { $cond: [{ $eq: ['$type', 'checkin'] }, 1, 0] } }, steps: { $sum: { $cond: [{ $eq: ['$type', 'step'] }, 1, 0] } }, days: { $addToSet: '$dateKey' } } }
      ]),
      User.find({ _id: { $in: ids } }).select('name avatar streak')
    ]);
    const byId = new Map(totals.map(row => [String(row._id), row]));
    const rows = people.map(person => {
      const total = byId.get(String(person._id));
      return {
        _id: person._id,
        name: person.name,
        avatar: person.avatar,
        streak: person.streak || 0,
        xp: total?.xp || 0,
        checkins: total?.checkins || 0,
        steps: total?.steps || 0,
        activeDays: total?.days.length || 0,
        isMe: person._id.equals(req.user._id)
      };
    }).sort((a, b) => b.xp - a.xp || b.streak - a.streak || a.name.localeCompare(b.name));

    let rank = 0;
    let previous = null;
    rows.forEach((row, index) => { if (row.xp !== previous) { rank = index + 1; previous = row.xp; } row.rank = rank; });
    res.json({ range, from, leaderboard: rows });
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({ message: 'Could not load the leaderboard.' });
  }
});

// "Ade Okafor" → "Ade O." so the all-users board doesn't publish full names.
const publicName = name => {
  const parts = String(name || 'keeptab user').trim().split(/\s+/).map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

const monthKey = key => key.slice(0, 7); // "2026-12-28" → "2026-12"
const monthLabel = month => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Top 2 by points for each of the last few finished calendar months. */
const pastWinners = async (thisMonthStart, months = 6) => {
  const start = new Date(`${thisMonthStart}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - months);
  const from = start.toISOString().slice(0, 10);
  const totals = await Activity.aggregate([
    { $match: { dateKey: { $gte: from, $lt: thisMonthStart } } },
    { $group: { _id: { user: '$user', month: { $substrBytes: ['$dateKey', 0, 7] } }, points: { $sum: '$points' } } },
    { $sort: { '_id.month': -1, points: -1 } }
  ]);
  const byMonth = new Map();
  totals.forEach(row => {
    const list = byMonth.get(row._id.month) || [];
    if (list.length < 2 && row.points > 0) list.push({ user: row._id.user, points: row.points });
    byMonth.set(row._id.month, list);
  });
  const ids = [...byMonth.values()].flat().map(row => row.user);
  const people = await User.find({ _id: { $in: ids }, role: { $ne: 'admin' } }).select('name avatar').lean();
  const named = new Map(people.map(person => [String(person._id), person]));
  return [...byMonth].map(([month, list]) => ({
    month,
    label: monthLabel(month),
    winners: list.filter(row => named.has(String(row.user))).map((row, index) => ({ place: index + 1, name: publicName(named.get(String(row.user)).name), avatar: named.get(String(row.user)).avatar, points: row.points, prize: RACE_PRIZES[index]?.prize }))
  })).filter(entry => entry.winners.length);
};

// GET /api/leaderboard/global (public) - Every member with streak and points (week, month, all time), monthly race and past winners
router.get('/global', async (req, res) => {
  try {
    const meId = optionalUserId(req);
    const today = getLocalDateKey(new Date(), 'UTC');
    const weekStart = rangeStart('week', 'UTC');
    const monthStart = rangeStart('month', 'UTC');
    const [people, totals, winners] = await Promise.all([
      User.find({ role: { $ne: 'admin' } }).select('name avatar streak timezone').lean(),
      Activity.aggregate([{ $group: {
        _id: '$user',
        all: { $sum: '$points' },
        month: { $sum: { $cond: [{ $gte: ['$dateKey', monthStart] }, '$points', 0] } },
        week: { $sum: { $cond: [{ $gte: ['$dateKey', weekStart] }, '$points', 0] } },
        lastDay: { $max: '$dateKey' }
      } }]),
      pastWinners(monthStart)
    ]);
    const byId = new Map(totals.map(row => [String(row._id), row]));
    const now = new Date();
    const rows = people.map(person => {
      const total = byId.get(String(person._id));
      // The stored streak only refreshes when someone is active, so it counts only if they were active today or yesterday.
      const localToday = getLocalDateKey(now, person.timezone || 'UTC');
      const live = total?.lastDay && total.lastDay >= shiftKey(localToday, -1) && total.lastDay.slice(0, 4) === localToday.slice(0, 4);
      const streak = live ? person.streak || 0 : 0;
      const { reached, next } = rewardFor(streak);
      return {
        _id: person._id,
        name: publicName(person.name),
        avatar: person.avatar,
        streak,
        points: { week: total?.week || 0, month: total?.month || 0, all: total?.all || 0 },
        reward: reached ? { days: reached.days, prize: reached.prize } : null,
        next: next ? { days: next.days, prize: next.prize, left: next.days - streak } : null,
        isMe: Boolean(meId) && String(person._id) === meId
      };
    }).sort((a, b) => b.points.all - a.points.all || b.streak - a.streak || a.name.localeCompare(b.name));

    const me = rows.find(row => row.isMe) || null;
    const raceTop = rows.filter(row => row.points.month > 0).sort((a, b) => b.points.month - a.points.month || b.streak - a.streak).slice(0, 2);
    res.json({
      tiers: REWARD_TIERS,
      total: rows.length,
      // The page re-ranks by week / month / all time; 200 keeps the payload small.
      leaderboard: rows.slice(0, 200),
      me,
      race: {
        month: monthKey(today),
        label: monthLabel(monthKey(today)),
        from: monthStart,
        to: today,
        prizes: RACE_PRIZES,
        top: raceTop.map((row, index) => ({ place: index + 1, _id: row._id, name: row.name, avatar: row.avatar, points: row.points.month, streak: row.streak, isMe: row.isMe, prize: RACE_PRIZES[index].prize })),
        me: me ? { points: me.points.month, place: rows.filter(row => row.points.month > me.points.month).length + 1 } : null
      },
      winners
    });
  } catch (error) {
    console.error('Global leaderboard error:', error);
    res.status(500).json({ message: 'Could not load the leaderboard.' });
  }
});

// GET /api/leaderboard/stream (public) - Server-sent events: tells open boards the moment someone earns or loses points
router.get('/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  const send = event => res.write(`event: activity\ndata: ${JSON.stringify({ userId: event.userId, points: event.points, type: event.type })}\n\n`);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
  bus.on('activity', send);
  req.on('close', () => { clearInterval(heartbeat); bus.off('activity', send); });
});

module.exports = router;
