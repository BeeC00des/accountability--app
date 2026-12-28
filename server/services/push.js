const webpush = require('web-push');
const User = require('../models/User');

/* Phone and desktop notifications (Web Push), like a native app's: they arrive even when keeptab is closed.
   Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (generate once with `npx web-push generate-vapid-keys`). */
const configured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
let ready = false;
const setup = () => {
  if (ready || !configured()) return ready;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || `mailto:${process.env.EMAIL_USER || 'support@keeptab.app'}`, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  ready = true;
  return ready;
};

/** Sends one notification to every device the user turned notifications on for; drops devices that are gone. */
const sendPush = async (userId, { title, body, url = '/inbox', tag }) => {
  if (!setup()) return 0;
  const user = await User.findById(userId).select('+pushSubscriptions notificationsEnabled');
  if (!user || !user.pushSubscriptions?.length) return 0;
  const payload = JSON.stringify({ title, body: String(body || '').slice(0, 240), url, tag });
  const gone = [];
  let sent = 0;
  await Promise.all(user.pushSubscriptions.map(async subscription => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, payload, { TTL: 60 * 60 * 12, urgency: 'high' });
      sent += 1;
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) gone.push(subscription.endpoint);
      else console.error('Push error:', error.statusCode || error.message);
    }
  }));
  if (gone.length) await User.updateOne({ _id: userId }, { $pull: { pushSubscriptions: { endpoint: { $in: gone } } } });
  return sent;
};

const TITLES = {
  automated: 'Time to check in ⏰',
  manual: 'A nudge from a friend 👋',
  encouragement: 'Someone is cheering you on 🎉',
  challenge: 'Challenge update 🏆',
  system: 'keeptab'
};
/** The notification for an inbox message (daily reminder, nudge, cheer, challenge or system note). */
const pushForReminder = async reminder => {
  if (!configured()) return;
  let title = TITLES[reminder.type] || 'keeptab';
  if (['manual', 'encouragement'].includes(reminder.type) && String(reminder.from) !== String(reminder.to)) {
    const from = await User.findById(reminder.from).select('name').lean();
    if (from?.name) title = reminder.type === 'manual' ? `${from.name} nudged you 👋` : `${from.name} is cheering you on 🎉`;
  }
  const url = reminder.type === 'challenge' ? '/challenge?tab=challenges' : reminder.type === 'automated' ? '/today' : '/inbox';
  await sendPush(reminder.to, { title, body: reminder.message, url, tag: reminder.type === 'automated' ? 'daily-reminder' : String(reminder._id) });
};

module.exports = { configured, sendPush, pushForReminder };
