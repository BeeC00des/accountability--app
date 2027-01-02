const express = require('express');
const { query } = require('express-validator');
const Activity = require('../models/Activity');
const Goal = require('../models/Goal');
const { protect } = require('../middleware/auth');
const { handleValidation } = require('../utils/validate');
const { getLocalDateKey } = require('../utils/timezone');
const { shiftKey } = require('../services/activity');

const router = express.Router();
router.use(protect);

// Rolling windows ending today (in the user's timezone); half and year use whole calendar months.
const RANGES = {
  week: { days: 7, bucket: 'day', label: 'Last 7 days' },
  biweekly: { days: 14, bucket: 'day', label: 'Last 2 weeks' },
  month: { days: 30, bucket: 'day', label: 'Last 30 days' },
  quarter: { days: 91, bucket: 'week', label: 'Last 3 months' },
  half: { months: 6, bucket: 'month', label: 'Last 6 months' },
  year: { months: 12, bucket: 'month', label: 'Last 12 months' }
};

const toUTC = key => new Date(`${key}T00:00:00Z`);
const daysBetween = (from, to) => Math.round((toUTC(to) - toUTC(from)) / 86400000) + 1; // inclusive
const monthKey = key => key.slice(0, 7);
const shiftMonth = (key, months) => {
  const date = toUTC(`${key.slice(0, 7)}-01`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
};
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

const windowFor = (range, today) => {
  const spec = RANGES[range];
  if (spec.months) {
    const start = shiftMonth(today, -(spec.months - 1));
    const prevStart = shiftMonth(start, -spec.months);
    return { start, end: today, prevStart, prevEnd: shiftKey(start, -1) };
  }
  const start = shiftKey(today, -(spec.days - 1));
  return { start, end: today, prevStart: shiftKey(start, -spec.days), prevEnd: shiftKey(start, -1) };
};

const longestRun = keys => {
  const sorted = [...new Set(keys)].sort();
  let best = 0; let run = 0; let previous = null;
  sorted.forEach(key => { run = previous && shiftKey(previous, 1) === key ? run + 1 : 1; best = Math.max(best, run); previous = key; });
  return best;
};

/** Check-ins done vs expected for each goal inside [start, end]. */
const goalStats = (goals, timezone, start, end) => goals.map(goal => {
  const created = getLocalDateKey(goal.createdAt, timezone);
  const from = created > start ? created : start;
  const span = from > end ? 0 : daysBetween(from, end);
  const expected = span ? (goal.frequency === 'weekly' ? Math.max(1, Math.ceil(span / 7)) : span) : 0;
  const keys = new Set();
  const moods = {};
  goal.checkIns.forEach(checkIn => {
    if (!checkIn.completed) return;
    const key = getLocalDateKey(checkIn.date, timezone);
    if (key < start || key > end) return;
    keys.add(key);
    if (checkIn.mood) moods[checkIn.mood] = (moods[checkIn.mood] || 0) + 1;
  });
  const done = Math.min(keys.size, expected || keys.size);
  return { _id: goal._id, title: goal.title, emoji: goal.emoji, frequency: goal.frequency, done, expected, rate: expected ? Math.round((done / expected) * 100) : 0, moods };
});

const totalsFor = (stats, activities, start, end) => {
  const inside = activities.filter(activity => activity.dateKey >= start && activity.dateKey <= end);
  const checkins = stats.reduce((sum, goal) => sum + goal.done, 0);
  const expected = stats.reduce((sum, goal) => sum + goal.expected, 0);
  return {
    checkins,
    expected,
    rate: expected ? Math.round((checkins / expected) * 100) : 0,
    activeDays: new Set(inside.map(activity => activity.dateKey)).size,
    days: daysBetween(start, end),
    xp: inside.reduce((sum, activity) => sum + activity.points, 0),
    steps: inside.filter(activity => activity.type === 'step').length,
    wins: inside.filter(activity => activity.type === 'challenge_win').length,
    bestStreak: longestRun(inside.map(activity => activity.dateKey))
  };
};

const seriesFor = (range, { start, end }, activities) => {
  const { bucket } = RANGES[range];
  const buckets = [];
  if (bucket === 'day') {
    for (let key = start; key <= end; key = shiftKey(key, 1)) {
      buckets.push({ from: key, to: key, label: range === 'month' ? DAY.format(toUTC(key)) : WEEKDAY.format(toUTC(key)), short: String(Number(key.slice(8))) });
    }
  } else if (bucket === 'week') {
    for (let to = end; to >= start; to = shiftKey(to, -7)) {
      const from = shiftKey(to, -6) < start ? start : shiftKey(to, -6);
      buckets.unshift({ from, to, label: `w/c ${DAY.format(toUTC(from))}`, short: DAY.format(toUTC(from)) });
    }
  } else {
    for (let key = start; key <= end; key = shiftMonth(key, 1)) {
      const last = shiftKey(shiftMonth(key, 1), -1);
      buckets.push({ from: key, to: last > end ? end : last, label: `${MONTH.format(toUTC(key))} ${key.slice(0, 4)}`, short: MONTH.format(toUTC(key)) });
    }
  }
  return buckets.map(item => {
    const inside = activities.filter(activity => activity.dateKey >= item.from && activity.dateKey <= item.to);
    return { ...item, checkins: inside.filter(a => a.type === 'checkin').length, steps: inside.filter(a => a.type === 'step').length, xp: inside.reduce((sum, a) => sum + a.points, 0), activeDays: new Set(inside.map(a => a.dateKey)).size };
  });
};

const daysInYear = year => ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365);
const MONTH_LONG = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });

// GET /api/reports/wrapped?year=2026 - A year wrapped up: days you showed up, best streak, totals (default: last year)
router.get('/wrapped', [query('year').optional().isInt({ min: 2020, max: 2100 }).toInt(), handleValidation], async (req, res) => {
  try {
    const timezone = req.user.timezone || 'UTC';
    const today = getLocalDateKey(new Date(), timezone);
    const year = req.query.year || Number(today.slice(0, 4)) - 1;
    const start = `${year}-01-01`;
    const end = `${year}-12-31`;
    const [activities, goals] = await Promise.all([
      Activity.find({ user: req.user._id, dateKey: { $gte: start, $lte: end } }).select('type dateKey points ref').lean(),
      Goal.find({ owner: req.user._id }).select('title emoji checkIns').lean()
    ]);
    const keys = [...new Set(activities.map(activity => activity.dateKey))].sort();
    const months = Array.from({ length: 12 }, (_, index) => {
      const prefix = `${year}-${String(index + 1).padStart(2, '0')}`;
      return { month: MONTH.format(toUTC(`${prefix}-01`)), days: keys.filter(key => key.startsWith(prefix)).length };
    });
    const best = months.reduce((top, item, index) => (item.days > top.days ? { ...item, index } : top), { days: 0, index: -1 });
    // The goal you checked in on most that year.
    const perGoal = goals.map(goal => ({
      title: goal.title,
      emoji: goal.emoji,
      checkins: new Set((goal.checkIns || []).filter(checkIn => checkIn.completed).map(checkIn => getLocalDateKey(checkIn.date, timezone)).filter(key => key >= start && key <= end)).size
    })).filter(goal => goal.checkins > 0).sort((a, b) => b.checkins - a.checkins);

    res.json({
      year,
      activeDays: keys.length,
      daysInYear: daysInYear(year),
      longestStreak: longestRun(keys),
      checkins: activities.filter(activity => activity.type === 'checkin').length,
      steps: activities.filter(activity => activity.type === 'step').length,
      wins: activities.filter(activity => activity.type === 'challenge_win').length,
      xp: activities.reduce((sum, activity) => sum + (activity.points || 0), 0),
      goals: perGoal.length,
      topGoal: perGoal[0] || null,
      bestMonth: best.index >= 0 ? { month: MONTH_LONG.format(toUTC(`${year}-${String(best.index + 1).padStart(2, '0')}-01`)), days: best.days } : null,
      firstDay: keys[0] || null,
      lastDay: keys[keys.length - 1] || null,
      months
    });
  } catch (error) {
    console.error('Wrapped error:', error);
    res.status(500).json({ message: 'Could not load your year.' });
  }
});

// GET /api/reports?range=week|biweekly|month|quarter|half|year - Your progress report for a period vs the one before
router.get('/', [
  query('range').optional().isIn(Object.keys(RANGES)).withMessage('Choose week, biweekly, month, quarter, half or year.'),
  query('year').optional().isInt({ min: 2020, max: 2100 }).withMessage('Choose a year.').toInt(),
  handleValidation
], async (req, res) => {
  try {
    const timezone = req.user.timezone || 'UTC';
    const today = getLocalDateKey(new Date(), timezone);
    // A calendar year (1 Jan – 31 Dec, or to today for this year), compared with the same stretch of the year before.
    const year = req.query.year || null;
    if (year && `${year}-01-01` > today) return res.status(400).json({ message: `${year} hasn't started yet.` });
    const range = year ? 'year' : (req.query.range || 'week');
    const win = year
      ? (() => {
        const end = `${year}-12-31` < today ? `${year}-12-31` : today;
        return { start: `${year}-01-01`, end, prevStart: `${year - 1}-01-01`, prevEnd: `${year - 1}${end.slice(4)}` };
      })()
      : windowFor(range, today);
    const [goals, activities] = await Promise.all([
      Goal.find({ owner: req.user._id, isActive: true }).select('title emoji frequency checkIns createdAt'),
      Activity.find({ user: req.user._id, dateKey: { $gte: win.prevStart, $lte: win.end } }).select('type dateKey points').lean()
    ]);
    const current = goalStats(goals, timezone, win.start, win.end);
    const previous = goalStats(goals, timezone, win.prevStart, win.prevEnd);
    const moods = current.reduce((all, goal) => { Object.entries(goal.moods).forEach(([mood, count]) => { all[mood] = (all[mood] || 0) + count; }); return all; }, {});

    res.json({
      range,
      year,
      label: year ? (win.end === today && !win.end.endsWith('12-31') ? `${year} so far` : String(year)) : RANGES[range].label,
      start: win.start,
      end: win.end,
      totals: totalsFor(current, activities, win.start, win.end),
      previousTotals: totalsFor(previous, activities, win.prevStart, win.prevEnd),
      series: seriesFor(range, win, activities),
      goals: current.filter(goal => goal.expected > 0).map(({ moods: _moods, ...goal }) => goal).sort((a, b) => b.rate - a.rate || b.done - a.done),
      moods
    });
  } catch (error) {
    console.error('Report error:', error);
    res.status(500).json({ message: 'Could not build your report.' });
  }
});

module.exports = router;
