/*
 * "Bring your own mentor, career coach or accountability buddy": a Community member invites someone by email
 * to work on one shared goal. They add dated steps to that goal and post reviews; both see a shared review page.
 */
const crypto = require('crypto');
const express = require('express');
const { body } = require('express-validator');
const Mentorship = require('../models/Mentorship');
const Goal = require('../models/Goal');
const User = require('../models/User');
const Activity = require('../models/Activity');
const Reminder = require('../models/Reminder');
const { protect } = require('../middleware/auth');
const { requirePremium } = require('../middleware/premium');
const { handleValidation, isObjectId, requireObjectIds } = require('../utils/validate');
const { getLocalDateKey } = require('../utils/timezone');
const { shiftKey } = require('../services/activity');
const { decorateGoal } = require('../services/goalStats');
const { sendMail, escape } = require('../services/mailer');

const INVITE_DAYS = 14;
const MAX_ACTIVE = 5;
const MAX_STEPS = 50;
const ROLES = ['mentor', 'career_coach', 'accountability_buddy'];
const ROLE_LABEL = { mentor: 'mentor', career_coach: 'career coach', accountability_buddy: 'accountability buddy' };
const article = role => (role === 'accountability_buddy' ? 'an' : 'a');
const STATUS_LABEL = { on_track: 'On track', needs_attention: 'Needs attention', ahead: 'Ahead of plan' };
const hash = token => crypto.createHash('sha256').update(token).digest('hex');
const siteUrl = path => `${(process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/+$/, '')}${path}`;
const when = date => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const emailTo = ({ to, name, subject, heading, lead, button, path }) => sendMail({
  to,
  subject,
  text: `Hi ${name || 'there'},\n\n${lead}\n\n${button}: ${siteUrl(path)}\n\n— doerstab`,
  html: `<div style="font:15px/1.5 -apple-system,Segoe UI,sans-serif;color:#111;max-width:520px"><h2 style="margin:0 0 12px">${escape(heading)}</h2>
    <p style="margin:0 0 20px">Hi ${escape(name || 'there')}, ${escape(lead)}</p>
    <p style="margin:0"><a href="${siteUrl(path)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">${escape(button)}</a></p></div>`
}).then(result => { if (!result.sent) console.warn(`Mentorship email not sent (${result.reason})`); return result; });

const inbox = (from, to, message) => Reminder.create({ from, to, type: 'system', message: message.slice(0, 300) }).catch(() => {});

/** Loads a mentorship the current user is part of; `role` is 'member' or 'mentor'. */
const load = async (req, res) => {
  const mentorship = await Mentorship.findById(req.params.id).populate('member', 'name avatar email timezone streak lastCheckIn notificationsEnabled').populate('mentor', 'name avatar email notificationsEnabled');
  const me = String(req.user._id);
  const role = mentorship && String(mentorship.member?._id) === me ? 'member' : mentorship && String(mentorship.mentor?._id) === me && mentorship.status === 'active' ? 'mentor' : null;
  if (!mentorship || !role || mentorship.status === 'ended') { res.status(404).json({ message: 'Mentorship not found.' }); return null; }
  return { mentorship, role };
};

const summary = (mentorship, goal, role) => ({
  _id: mentorship._id,
  role,
  supporterRole: mentorship.role || 'mentor',
  status: mentorship.status,
  mentorEmail: mentorship.mentorEmail,
  member: mentorship.member && { _id: mentorship.member._id, name: mentorship.member.name, avatar: mentorship.member.avatar },
  mentor: mentorship.mentor && { _id: mentorship.mentor._id, name: mentorship.mentor.name, avatar: mentorship.mentor.avatar },
  goal: goal && { _id: goal._id, title: goal.title, emoji: goal.emoji, startDate: goal.startDate, endDate: goal.endDate, steps: goal.todos.length, done: goal.todos.filter(t => t.done).length },
  lastReview: mentorship.reviews?.length ? mentorship.reviews[mentorship.reviews.length - 1] : null,
  createdAt: mentorship.createdAt
});

const router = express.Router();
router.use(protect);

// GET /api/mentorships - Mine as a member, mine as a mentor, and invites waiting for my email
router.get('/', async (req, res) => {
  try {
    const [asMember, asMentor, invites] = await Promise.all([
      Mentorship.find({ member: req.user._id, status: { $ne: 'ended' } }).populate('mentor', 'name avatar').populate('goal', 'title emoji startDate endDate todos.done').sort({ createdAt: -1 }),
      Mentorship.find({ mentor: req.user._id, status: 'active' }).populate('member', 'name avatar').populate('goal', 'title emoji startDate endDate todos.done').sort({ createdAt: -1 }),
      Mentorship.find({ mentorEmail: req.user.email, status: 'invited' }).populate('member', 'name avatar').populate('goal', 'title emoji').sort({ createdAt: -1 })
    ]);
    res.json({
      asMember: asMember.map(m => summary(m, m.goal, 'member')),
      asMentor: asMentor.map(m => summary(m, m.goal, 'mentor')),
      invites: invites.map(m => ({ _id: m._id, supporterRole: m.role || 'mentor', member: m.member && { name: m.member.name, avatar: m.member.avatar }, goal: m.goal && { title: m.goal.title, emoji: m.goal.emoji } }))
    });
  } catch (error) {
    console.error('List mentorships error:', error);
    res.status(500).json({ message: 'Could not load your mentorships.' });
  }
});

// POST /api/mentorships { mentorEmail, goalId } or { mentorEmail, newGoal: { title, endDate } } - Invite your mentor
router.post('/', requirePremium, [
  body('mentorEmail').isEmail().withMessage('Enter their email address.').normalizeEmail({ gmail_remove_dots: false }),
  body('role').optional().isIn(ROLES).withMessage('Choose mentor, career coach or accountability buddy.'),
  body('goalId').optional({ values: 'falsy' }).custom(isObjectId),
  body('newGoal.title').optional().isString().trim().isLength({ min: 2, max: 100 }).withMessage('Name the goal (2–100 characters).'),
  body('newGoal.endDate').optional({ values: 'falsy' }).isISO8601().withMessage('Pick a valid end date.'),
  handleValidation
], async (req, res) => {
  try {
    const mentorEmail = req.body.mentorEmail.toLowerCase();
    const role = req.body.role || 'mentor';
    const label = ROLE_LABEL[role];
    if (mentorEmail === req.user.email) return res.status(400).json({ message: `Invite someone else as your ${label}.` });
    if (await Mentorship.countDocuments({ member: req.user._id, status: { $ne: 'ended' } }) >= MAX_ACTIVE) return res.status(400).json({ message: `You can work with up to ${MAX_ACTIVE} people at a time.` });

    let goal;
    if (req.body.goalId) {
      goal = await Goal.findOne({ _id: req.body.goalId, owner: req.user._id, isActive: true });
      if (!goal) return res.status(404).json({ message: 'Goal not found.' });
      if (await Mentorship.exists({ goal: goal._id, role, status: { $ne: 'ended' } })) return res.status(409).json({ message: `This goal already has ${article(role)} ${label}.` });
    } else if (req.body.newGoal?.title) {
      const start = new Date();
      const end = req.body.newGoal.endDate ? new Date(req.body.newGoal.endDate) : new Date(start.getTime() + 90 * 86400000);
      if (end <= start) return res.status(400).json({ message: 'The end date must be in the future.' });
      goal = await Goal.create({ owner: req.user._id, title: req.body.newGoal.title.trim(), frequency: 'weekly', category: 'personal', startDate: start, endDate: end, targetDays: Math.max(1, Math.round((end - start) / 86400000)), year: start.getFullYear() });
    } else {
      return res.status(400).json({ message: 'Choose the goal you’re working on together.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const existing = await User.findOne({ email: mentorEmail }).select('name');
    const mentorship = await Mentorship.create({ member: req.user._id, role, mentorEmail, goal: goal._id, inviteTokenHash: hash(token), inviteExpires: new Date(Date.now() + INVITE_DAYS * 86400000) });
    const path = `/mentorship/accept?token=${token}&email=${encodeURIComponent(mentorEmail)}`;
    const mail = await emailTo({
      to: mentorEmail, name: existing?.name,
      subject: `${req.user.name} invited you to be their ${label} on doerstab`,
      heading: `You’re invited to be ${article(role)} ${label}`,
      lead: `${req.user.name} is working towards “${goal.title}” and would like you as their ${label}. Accept to add the steps to get there (with dates), follow their progress, and leave reviews. ${existing ? 'Sign in with this email to accept.' : 'Create a free account with this email to accept.'}`,
      button: 'Accept and add steps', path
    });
    if (existing) await inbox(req.user._id, existing._id, `🧭 ${req.user.name} invited you to be their ${label} on “${goal.title}”. Open Mentoring to accept.`);
    res.status(201).json({
      message: mail.sent ? `Invite sent to ${mentorEmail}.` : `Invite created. Email isn’t set up yet — send this link to ${mentorEmail}.`,
      inviteLink: mail.sent ? undefined : siteUrl(path),
      mentorship: summary(await mentorship.populate('member', 'name avatar'), goal, 'member')
    });
  } catch (error) {
    console.error('Invite mentor error:', error);
    res.status(500).json({ message: 'Could not send the invite.' });
  }
});

// POST /api/mentorships/accept { token } - Mentor accepts (must be signed in with the invited email)
router.post('/accept', [body('token').isString().isLength({ min: 64, max: 64 }), handleValidation], async (req, res) => {
  try {
    const mentorship = await Mentorship.findOne({ inviteTokenHash: hash(req.body.token) }).select('+inviteTokenHash +inviteExpires').populate('member', 'name email notificationsEnabled').populate('goal', 'title');
    if (!mentorship || mentorship.status === 'ended') return res.status(404).json({ message: 'This invite isn’t valid any more.' });
    if (mentorship.status === 'active') {
      if (String(mentorship.mentor) === String(req.user._id)) return res.json({ message: 'Already accepted.', id: mentorship._id });
      return res.status(409).json({ message: 'This invite was already accepted.' });
    }
    if (mentorship.inviteExpires < new Date()) return res.status(410).json({ message: 'This invite has expired. Ask them to send a new one.' });
    if (mentorship.mentorEmail !== req.user.email) return res.status(403).json({ message: `This invite was sent to ${mentorship.mentorEmail}. Sign in with that email to accept.` });
    if (String(mentorship.member._id) === String(req.user._id)) return res.status(400).json({ message: 'You can’t accept your own invite.' });
    const label = ROLE_LABEL[mentorship.role || 'mentor'];
    mentorship.mentor = req.user._id;
    mentorship.status = 'active';
    mentorship.acceptedAt = new Date();
    mentorship.inviteTokenHash = undefined;
    await mentorship.save();
    await inbox(req.user._id, mentorship.member._id, `🤝 ${req.user.name} accepted your invite and is now your ${label} for “${mentorship.goal?.title}”.`);
    if (mentorship.member.notificationsEnabled !== false) {
      emailTo({ to: mentorship.member.email, name: mentorship.member.name, subject: `${req.user.name} is now your ${label}`, heading: `Your ${label} said yes`, lead: `${req.user.name} accepted your invite for “${mentorship.goal?.title}”. They’ll add the steps to get there — you’ll see them on your goal.`, button: 'Open your review page', path: `/mentorship/${mentorship._id}` });
    }
    res.json({ message: `You’re now their ${label}.`, id: mentorship._id });
  } catch (error) {
    console.error('Accept mentorship error:', error);
    res.status(500).json({ message: 'Could not accept the invite.' });
  }
});

// GET /api/mentorships/:id - The review page: goal, dated steps, 28 days of check-ins, reviews
router.get('/:id', requireObjectIds('id'), async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    const { mentorship, role } = found;
    const goal = await Goal.findOne({ _id: mentorship.goal, isActive: true });
    if (!goal) return res.status(404).json({ message: 'The shared goal was deleted.' });
    const timezone = mentorship.member.timezone || 'UTC';
    const today = getLocalDateKey(new Date(), timezone);
    const from = shiftKey(today, -27);
    const activity = await Activity.find({ user: mentorship.member._id, ref: goal._id, dateKey: { $gte: from } }).select('dateKey type');
    const decorated = decorateGoal(goal, timezone);
    delete decorated.checkIns; // private notes stay private
    const reviews = await Mentorship.populate(mentorship, { path: 'reviews.author', select: 'name avatar' });
    res.json({
      ...summary(mentorship, goal, role),
      goal: decorated,
      member: { _id: mentorship.member._id, name: mentorship.member.name, avatar: mentorship.member.avatar, streak: mentorship.member.streak, lastCheckIn: mentorship.member.lastCheckIn },
      days: Array.from({ length: 28 }, (_, index) => { const key = shiftKey(from, index); return { date: key, active: activity.some(item => item.dateKey === key) }; }),
      reviews: reviews.reviews.slice().reverse().map(r => ({ _id: r._id, status: r.status, note: r.note, createdAt: r.createdAt, author: r.author && { name: r.author.name, avatar: r.author.avatar } }))
    });
  } catch (error) {
    console.error('Mentorship review error:', error);
    res.status(500).json({ message: 'Could not load the review.' });
  }
});

// POST /api/mentorships/:id/steps { title, dueDate } - Mentor adds a dated step to the shared goal
router.post('/:id/steps', requireObjectIds('id'), [
  body('title').isString().trim().isLength({ min: 2, max: 200 }).withMessage('Describe the step (2–200 characters).'),
  body('dueDate').isISO8601().withMessage('Pick a due date for this step.'),
  handleValidation
], async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    const { mentorship, role } = found;
    if (role !== 'mentor') return res.status(403).json({ message: 'Only the person you invited adds steps here.' });
    const goal = await Goal.findOne({ _id: mentorship.goal, isActive: true });
    if (!goal) return res.status(404).json({ message: 'The shared goal was deleted.' });
    if (goal.todos.length >= MAX_STEPS) return res.status(400).json({ message: `A goal can have up to ${MAX_STEPS} steps.` });
    const dueDate = new Date(req.body.dueDate);
    goal.todos.push({ title: req.body.title.trim(), dueDate, addedBy: req.user._id, addedByName: req.user.name, addedByRole: mentorship.role || 'mentor' });
    if (goal.endDate && dueDate > goal.endDate) { goal.endDate = dueDate; goal.targetDays = Math.max(1, Math.round((dueDate - goal.startDate) / 86400000)); }
    await goal.save();
    await inbox(req.user._id, mentorship.member._id, `🧭 ${req.user.name} added a step to “${goal.title}”: ${req.body.title.trim()} (due ${when(dueDate)}).`);
    res.status(201).json({ message: 'Step added.', goal: decorateGoal(goal, mentorship.member.timezone || 'UTC') });
  } catch (error) {
    console.error('Mentor add step error:', error);
    res.status(500).json({ message: 'Could not add this step.' });
  }
});

// PATCH /api/mentorships/:id/steps/:stepId { title?, dueDate? } and DELETE - Mentor edits their steps
router.patch('/:id/steps/:stepId', requireObjectIds('id', 'stepId'), [
  body('title').optional().isString().trim().isLength({ min: 2, max: 200 }),
  body('dueDate').optional().isISO8601(),
  handleValidation
], async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    if (found.role !== 'mentor') return res.status(403).json({ message: 'Only the person you invited edits steps here.' });
    const goal = await Goal.findOne({ _id: found.mentorship.goal, isActive: true });
    const step = goal?.todos.id(req.params.stepId);
    if (!step) return res.status(404).json({ message: 'Step not found.' });
    if (req.body.title !== undefined) step.title = req.body.title.trim();
    if (req.body.dueDate !== undefined) step.dueDate = new Date(req.body.dueDate);
    await goal.save();
    res.json({ message: 'Step updated.', goal: decorateGoal(goal, found.mentorship.member.timezone || 'UTC') });
  } catch (error) {
    console.error('Mentor edit step error:', error);
    res.status(500).json({ message: 'Could not update this step.' });
  }
});

router.delete('/:id/steps/:stepId', requireObjectIds('id', 'stepId'), async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    if (found.role !== 'mentor') return res.status(403).json({ message: 'Only the person you invited removes steps here.' });
    const goal = await Goal.findOne({ _id: found.mentorship.goal, isActive: true });
    const step = goal?.todos.id(req.params.stepId);
    if (!step) return res.status(404).json({ message: 'Step not found.' });
    if (String(step.addedBy) !== String(req.user._id)) return res.status(403).json({ message: 'You can only remove steps you added.' });
    step.deleteOne();
    await goal.save();
    res.json({ message: 'Step removed.', goal: decorateGoal(goal, found.mentorship.member.timezone || 'UTC') });
  } catch (error) {
    console.error('Mentor remove step error:', error);
    res.status(500).json({ message: 'Could not remove this step.' });
  }
});

// POST /api/mentorships/:id/reviews { status, note } - Mentor posts a review
router.post('/:id/reviews', requireObjectIds('id'), [
  body('status').isIn(Object.keys(STATUS_LABEL)).withMessage('Choose how it’s going.'),
  body('note').optional().isString().trim().isLength({ max: 1000 }),
  handleValidation
], async (req, res) => {
  try {
    const found = await load(req, res);
    if (!found) return;
    const { mentorship, role } = found;
    if (role !== 'mentor') return res.status(403).json({ message: 'Only the person you invited writes reviews.' });
    mentorship.reviews.push({ author: req.user._id, status: req.body.status, note: req.body.note || '' });
    await mentorship.save();
    await inbox(req.user._id, mentorship.member._id, `📝 New review from ${req.user.name}: ${STATUS_LABEL[req.body.status]}${req.body.note ? ` — “${req.body.note.slice(0, 120)}”` : ''}`);
    if (mentorship.member.notificationsEnabled !== false) {
      emailTo({ to: mentorship.member.email, name: mentorship.member.name, subject: `New review from ${req.user.name}: ${STATUS_LABEL[req.body.status]}`, heading: `Review: ${STATUS_LABEL[req.body.status]}`, lead: `${req.user.name} reviewed your progress.${req.body.note ? ` “${req.body.note}”` : ''}`, button: 'See the review', path: `/mentorship/${mentorship._id}` });
    }
    res.status(201).json({ message: 'Review posted.' });
  } catch (error) {
    console.error('Mentor review error:', error);
    res.status(500).json({ message: 'Could not post the review.' });
  }
});

// DELETE /api/mentorships/:id - Member ends the mentorship (or cancels a pending invite)
router.delete('/:id', requireObjectIds('id'), async (req, res) => {
  try {
    const mentorship = await Mentorship.findOne({ _id: req.params.id, member: req.user._id, status: { $ne: 'ended' } });
    if (!mentorship) return res.status(404).json({ message: 'Mentorship not found.' });
    mentorship.status = 'ended';
    await mentorship.save();
    res.json({ message: mentorship.mentor ? 'Mentorship ended.' : 'Invite cancelled.' });
  } catch (error) {
    console.error('End mentorship error:', error);
    res.status(500).json({ message: 'Could not end this mentorship.' });
  }
});

module.exports = router;
