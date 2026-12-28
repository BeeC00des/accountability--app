import { API } from '../context/AuthContext';
import { ANALYTICS_KEY, getConsent } from './consent';

/* First-party page stats: one view per page, plus time on page sent when it's left or hidden.
   The visitor id is only kept with analytics consent; the session id lives in sessionStorage. */
const randomId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

const sessionId = () => {
  try {
    let id = window.sessionStorage.getItem('keeptab-session');
    if (!id) { id = randomId(); window.sessionStorage.setItem('keeptab-session', id); }
    return id;
  } catch { return randomId(); }
};

const visitorId = () => {
  if (!getConsent().analytics) return null;
  try {
    let id = window.localStorage.getItem(ANALYTICS_KEY);
    if (!id) { id = randomId(); window.localStorage.setItem(ANALYTICS_KEY, id); }
    return id;
  } catch { return null; }
};

let current = null; // { id, started, hiddenFor, hiddenAt }

const base = () => (API.defaults.baseURL || '/api').replace(/\/+$/, '');

/** Sends the time spent on the current page. */
const flush = () => {
  if (!current?.id) return;
  const hidden = current.hiddenAt ? Date.now() - current.hiddenAt : 0;
  const seconds = Math.round((Date.now() - current.started - current.hiddenFor - hidden) / 1000);
  const payload = JSON.stringify({ id: current.id, duration: Math.max(0, seconds) });
  try {
    if (navigator.sendBeacon) navigator.sendBeacon(`${base()}/analytics/leave`, new Blob([payload], { type: 'text/plain' }));
    else fetch(`${base()}/analytics/leave`, { method: 'POST', body: payload, headers: { 'Content-Type': 'text/plain' }, keepalive: true });
  } catch { /* stats are best-effort */ }
};

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!current) return;
    if (document.hidden) { current.hiddenAt = Date.now(); flush(); } else if (current.hiddenAt) { current.hiddenFor += Date.now() - current.hiddenAt; current.hiddenAt = null; }
  });
  window.addEventListener('pagehide', flush);
}

/** Call on every route change. */
export async function trackPage(path) {
  flush();
  current = { id: null, started: Date.now(), hiddenFor: 0, hiddenAt: null };
  const mine = current;
  try {
    const { data } = await API.post('/analytics/view', { path, sessionId: sessionId(), visitorId: visitorId(), referrer: document.referrer || '' });
    mine.id = data?.id || null;
  } catch { /* stats are best-effort */ }
}
