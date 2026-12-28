import React, { useEffect, useState } from 'react';
import { Dialog, Icon } from './ui';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { enablePush, pushStatus } from '../lib/push';

/* Daily reminders are on for every account; this asks once (then weekly at most) to also allow them on this device. */
const ASKED_KEY = 'keeptab-push-asked';
const WEEK = 7 * 24 * 60 * 60 * 1000;

export default function NotificationPrompt() {
  const { user } = useAuth();
  const { notify } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || user.notificationsEnabled === false) return undefined;
    let asked = 0;
    try { asked = Number(window.localStorage.getItem(ASKED_KEY)) || 0; } catch { /* storage unavailable */ }
    if (Date.now() - asked < WEEK) return undefined;
    let alive = true;
    // Wait a moment so the prompt doesn't cover the page as it loads.
    const timer = setTimeout(async () => {
      const status = await pushStatus().catch(() => 'unsupported');
      if (alive && status === 'off' && Notification.permission === 'default') setOpen(true);
    }, 2500);
    return () => { alive = false; clearTimeout(timer); };
  }, [user]);

  const remember = () => { try { window.localStorage.setItem(ASKED_KEY, String(Date.now())); } catch { /* storage unavailable */ } };
  const close = () => { remember(); setOpen(false); };
  const turnOn = async () => {
    setBusy(true);
    const result = await enablePush().catch(() => 'off');
    remember();
    setBusy(false);
    setOpen(false);
    notify(result === 'on' ? 'Daily reminders will arrive on this device' : result === 'blocked' ? 'Notifications are blocked in your browser settings' : 'You can turn them on any time in your profile');
  };

  if (!open) return null;
  return (
    <Dialog icon="notifications_active" title="Get your daily reminders here" description="Your reminders are on. Allow notifications so they reach this device, even when keeptab is closed." onClose={close}
      actions={<>
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={close}>Not now</button>
        <button type="button" className="btn btn-filled state-layer" onClick={turnOn} disabled={busy}><Icon name="notifications" />{busy ? 'Turning on…' : 'Turn on'}</button>
      </>}>
      <p className="body-medium text-variant">You can change your reminder times or turn them off in your profile.</p>
    </Dialog>
  );
}
