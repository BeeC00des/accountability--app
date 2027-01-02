/*
 * Sends the welcome email to every registered member, once.
 *   npm run welcome-all                 dry run: lists who would get it, sends nothing
 *   npm run welcome-all -- --send       sends it
 * Options: --site=https://www.keeptab.co   --skip=a@x.com,b@y.com
 * Skips members who turned off update emails, test addresses and anything in --skip.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const { sendMail, emailConfigured } = require('../services/mailer');
const { welcomeEmail } = require('../services/welcomeEmail');

const arg = name => (process.argv.find(value => value.startsWith(`--${name}=`)) || '').split('=').slice(1).join('=');
const send = process.argv.includes('--send');
const site = arg('site') || process.env.PUBLIC_SITE_URL || 'https://www.keeptab.co';
const skip = new Set(arg('skip').split(',').map(value => value.trim().toLowerCase()).filter(Boolean));
const looksFake = email => /@(example\.(com|org|net)|[^@]+\.(invalid|test|local))$/i.test(email);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const users = await User.find({}).select('name email emailUpdates').sort({ createdAt: 1 }).lean();
  const recipients = users.filter(user => user.email && user.emailUpdates !== false && !looksFake(user.email) && !skip.has(user.email.toLowerCase()));
  console.log(`${users.length} members · ${recipients.length} will get the welcome email · ${users.length - recipients.length} skipped`);
  console.log(`Site link: ${site}/board?tour=1`);
  if (!send) {
    recipients.forEach((user, index) => console.log(`${String(index + 1).padStart(3)}. ${(user.name || '').split(' ')[0] || 'there'}`));
    console.log('\nDry run only. Add --send to send.');
    return process.exit(0);
  }
  if (!emailConfigured()) { console.error('Email is not set up (RESEND_API_KEY / EMAIL_FROM).'); return process.exit(1); }
  let sent = 0;
  const failed = [];
  for (const user of recipients) {
    // eslint-disable-next-line no-await-in-loop
    const result = await sendMail({ to: user.email, ...welcomeEmail({ name: user.name, site }) });
    if (result.sent) sent += 1; else failed.push(`${user.email}: ${result.reason}`);
    // eslint-disable-next-line no-await-in-loop
    await wait(600); // Resend allows about 2 emails a second
  }
  console.log(`Sent ${sent} of ${recipients.length}.`);
  if (failed.length) console.log(`Failed:\n${failed.join('\n')}`);
  return process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
