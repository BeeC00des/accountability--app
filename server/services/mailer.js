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
  if (!from || !from.includes('@')) {
    // With Resend, send from the keeptab domain (it must be verified in Resend); with SMTP, from the mail account itself.
    if ((process.env.RESEND_API_KEY || '').trim()) return '"keeptab" <hello@keeptab.co>';
    return `"keeptab" <${process.env.EMAIL_USER}>`;
  }
  return from.includes('<') ? from : `"keeptab" <${from}>`;
};

// Resend's web API (HTTPS) works on hosts that block mail ports, like Render's free plan. Preferred when set.
const RESEND_KEY = () => (process.env.RESEND_API_KEY || '').trim();
const smtpConfigured = () => Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS
  && !/your_|example/i.test(`${process.env.EMAIL_USER}${process.env.EMAIL_PASS}`));
const configured = () => Boolean(RESEND_KEY()) || smtpConfigured();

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

const sendWithResend = async ({ to, subject, text, html, replyTo }) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_KEY()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: fromAddress(), to: String(to).split(',').map(a => a.trim()).filter(Boolean), subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Resend error ${response.status}`);
  }
};

/** Sends an email; never throws. Returns { sent, reason }. */
const sendMail = async ({ to, subject, text, html, replyTo }) => {
  if (!configured()) return { sent: false, reason: 'Email is not set up: add RESEND_API_KEY (or EMAIL_HOST, EMAIL_USER and EMAIL_PASS) to server/.env.' };
  try {
    if (RESEND_KEY()) {
      await sendWithResend({ to, subject, text, html, replyTo });
      return { sent: true };
    }
    await getTransport().sendMail({ from: fromAddress(), to, subject, text, html, replyTo });
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: error.message };
  }
};

/** Checks the mail login without sending anything. Cached for 5 minutes. */
let lastCheck = null;
const checkEmail = async () => {
  if (!configured()) return { ok: false, from: null, error: 'Email is not set up on the server. Add RESEND_API_KEY and EMAIL_FROM on Render.' };
  // A working sender is re-checked every 6 hours; a broken one every 5 minutes.
  if (lastCheck && Date.now() - lastCheck.at < (lastCheck.ok ? 6 * 60 : 5) * 60 * 1000) return lastCheck.result;
  const from = fromAddress();
  let result;
  try {
    if (RESEND_KEY()) {
      // Send-only keys can't list domains, so send to Resend's test inbox (reaches no one) to prove the sender works.
      await sendWithResend({ to: 'delivered@resend.dev', subject: 'keeptab sender check', text: 'Checking that keeptab can send email.' });
      lastCheck = { at: Date.now(), ok: true, result: { ok: true, from, error: null } };
      return lastCheck.result;
    }
    await getTransport().verify();
    result = { ok: true, from, error: null };
    lastCheck = { at: Date.now(), ok: true, result };
    return result;
  } catch (error) {
    result = { ok: false, from, error: error.message };
  }
  lastCheck = { at: Date.now(), result };
  return result;
};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

module.exports = { ADMIN_EMAIL, SUPPORT_EMAIL, NOTIFY_EMAIL, sendMail, escape, emailConfigured: configured, checkEmail };
