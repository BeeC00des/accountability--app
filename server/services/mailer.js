const nodemailer = require('nodemailer');

// Where Premium requests are sent. Override with ADMIN_EMAIL in server/.env.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'ajayibcd@gmail.com';
// Feedback and support messages go here (defaults to the admin address).
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || ADMIN_EMAIL;

// Who new-sign-up alerts go to: NOTIFY_EMAIL, else the first ADMIN_EMAIL address.
const NOTIFY_EMAIL = (process.env.NOTIFY_EMAIL || ADMIN_EMAIL).split(',')[0].trim();
// The sender people see, e.g. keeptab <hello@keeptab.co>. The mail provider must be allowed to send as this address.
const fromAddress = () => {
  const from = (process.env.EMAIL_FROM || '').trim();
  if (!from) return `"keeptab" <${process.env.EMAIL_USER}>`;
  return from.includes('<') ? from : `"keeptab" <${from}>`;
};

const configured = () => Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS
  && !/your_|example/i.test(`${process.env.EMAIL_USER}${process.env.EMAIL_PASS}`));

let transport = null;
const getTransport = () => {
  if (!transport) {
    const port = Number(process.env.EMAIL_PORT) || 587;
    transport = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
      // Fail fast instead of hanging requests when the mail server is slow or unreachable.
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000
    });
  }
  return transport;
};

/** Sends an email; never throws. Returns { sent, reason }. */
const sendMail = async ({ to, subject, text, html, replyTo }) => {
  if (!configured()) return { sent: false, reason: 'Email is not set up: add EMAIL_USER and EMAIL_PASS to server/.env.' };
  try {
    await getTransport().sendMail({ from: fromAddress(), to, subject, text, html, replyTo });
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: error.message };
  }
};

/** Checks the mail login without sending anything. Cached for 5 minutes. */
let lastCheck = null;
const checkEmail = async () => {
  if (!configured()) return { ok: false, from: null, error: 'Email is not set up on the server (EMAIL_HOST, EMAIL_USER, EMAIL_PASS).' };
  if (lastCheck && Date.now() - lastCheck.at < 5 * 60 * 1000) return lastCheck.result;
  const from = fromAddress();
  let result;
  try {
    await getTransport().verify();
    result = { ok: true, from, error: null };
  } catch (error) {
    result = { ok: false, from, error: error.message };
  }
  lastCheck = { at: Date.now(), result };
  return result;
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

module.exports = { ADMIN_EMAIL, SUPPORT_EMAIL, NOTIFY_EMAIL, sendMail, escape, emailConfigured: configured, checkEmail };
