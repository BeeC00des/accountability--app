const { escape } = require('./mailer');

const STEPS = [
  ['Build your vision board.', 'Add pictures and words for the year you want.'],
  ['Turn one picture into a small goal.', 'Keep it small enough to do today.'],
  ['Check in every day.', 'Each check-in grows your streak. Aim for your first 30 days.'],
  ['Follow the pointer.', 'It will guide you around keeptab and show you how everything works.']
];

/** The welcome email: subject, plain text and HTML. `site` is the public web address, e.g. https://www.keeptab.co. */
const welcomeEmail = ({ name, site }) => {
  const first = (name || 'there').trim().split(/\s+/)[0] || 'there';
  const base = String(site).replace(/\/+$/, '');
  const tour = `${base}/board?tour=1`;
  const shown = base.replace(/^https?:\/\/(www\.)?/, '');
  return {
    subject: `Welcome to keeptab, ${first}! 🎉`,
    text: [
      `Welcome to keeptab, ${first}! 🎉`,
      'Congratulations on choosing growth this season!',
      'You now have an accountability buddy to help you keep going, one small step at a time. Start with a 30-day streak and see how far you get.',
      "You've taken the first step. Here's how to get going in two minutes:",
      STEPS.map(([title, body], index) => `${index + 1}. ${title} ${body}`).join('\n'),
      `Take a tour: ${tour}`,
      'Have a question? Just reply to this email. We read every one.',
      "Enjoy keeptab. We're here to support you.",
      `The keeptab team\n${shown}`
    ].join('\n\n'),
    html: `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#111;max-width:560px;margin:0 auto">
      <p style="margin:0 0 20px;font-weight:700;font-size:18px">keeptab</p>
      <h2 style="margin:0 0 14px;font-size:22px">Welcome to keeptab, ${escape(first)}! 🎉</h2>
      <p style="margin:0 0 14px">Congratulations on choosing growth this season! 🌱</p>
      <p style="margin:0 0 14px">You now have an accountability buddy to help you keep going, one small step at a time. Start with a <strong>30-day streak</strong> and see how far you get.</p>
      <p style="margin:0 0 10px">You've taken the first step. Here's how to get going in two minutes:</p>
      <ol style="margin:0 0 6px;padding-left:20px">${STEPS.map(([title, body]) => `<li style="margin-bottom:8px"><strong>${title}</strong> ${body}</li>`).join('')}</ol>
      <p style="margin:20px 0 24px"><a href="${tour}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">Take a tour</a></p>
      <p style="margin:0 0 14px">Have a question? Just reply to this email. We read every one.</p>
      <p style="margin:0 0 20px">Enjoy keeptab. We're here to support you.</p>
      <p style="margin:0;color:#555">The keeptab team<br><a href="${base}" style="color:#555">${escape(shown)}</a></p></div>`
  };
};

module.exports = { welcomeEmail };
