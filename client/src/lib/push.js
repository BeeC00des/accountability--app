import { API } from '../context/AuthContext';

/* Phone and desktop notifications (Web Push), so daily reminders arrive like any app's, even with keeptab closed. */

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** True when opened from the Home Screen icon (iPhone needs this for notifications). */
export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = base64 => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(padded);
  return Uint8Array.from(raw, char => char.charCodeAt(0));
};

/**
 * Where this device stands: 'on', 'off', 'blocked', 'install' (iPhone not yet on the Home Screen)
 * or 'unsupported'.
 */
export async function pushStatus() {
  if (!pushSupported()) return isIos() && !isInstalled() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  return subscription && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks permission, subscribes this device and registers it with the server. Must run from a tap. */
export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const { data } = await API.get('/push/key');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
  await API.post('/push/subscribe', { subscription: subscription.toJSON() });
  return 'on';
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await API.post('/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => {});
    await subscription.unsubscribe();
  }
  return 'off';
}

export const sendTestPush = () => API.post('/push/test');

/** Keeps the server's copy fresh (browsers sometimes renew a subscription). Safe to call on every load. */
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) await API.post('/push/subscribe', { subscription: subscription.toJSON() }).catch(() => {});
}
