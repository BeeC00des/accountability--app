import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiError } from '../lib/format';
import { disablePush, enablePush, isIos, pushStatus, sendTestPush } from '../lib/push';
import { Icon } from './ui';

const COPY = {
  on: 'On for this device. Reminders, nudges and cheers arrive even when keeptab is closed.',
  off: 'Get your daily reminders like any app, even when keeptab is closed.',
  blocked: 'Blocked for keeptab. Allow notifications in your phone or browser settings, then come back.',
  install: 'On iPhone, add keeptab to your Home Screen first: tap Share, then “Add to Home Screen”, then open keeptab from the new icon.',
  unsupported: 'This browser can’t show notifications. Try Chrome on Android or a computer, or Safari on iPhone from the Home Screen.'
};

/** "Phone notifications" row: turn web push on or off for this device, and send a test. */
export default function PushNotifications({ compact = false }) {
  const { notify } = useApp();
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushStatus().then(setStatus).catch(() => setStatus('unsupported')); }, []);

  const run = async action => {
    setBusy(true);
    try {
      const next = await action();
      setStatus(next);
      if (next === 'on') notify('Notifications are on for this device');
      if (next === 'blocked') notify('Notifications are blocked. Allow them in your settings.');
    } catch (error) {
      notify(apiError(error, 'Could not turn on notifications. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    try { await sendTestPush(); notify('Test sent. It should arrive in a few seconds.'); } catch (error) { notify(apiError(error, 'Could not send a test.')); } finally { setBusy(false); }
  };

  if (status === 'loading' || (compact && ['on', 'unsupported'].includes(status))) return null;
  return (
    <div className={`push-card${compact ? ' compact' : ''} is-${status}`}>
      <span className="push-card-icon" aria-hidden="true"><Icon name={status === 'on' ? 'notifications_active' : status === 'install' ? 'add_to_home_screen' : 'notifications'} /></span>
      <span className="push-card-text">
        <span className="body-large">Phone notifications</span>
        <span className="body-medium text-variant">{COPY[status]}</span>
      </span>
      <span className="push-card-actions">
        {status === 'off' && <button type="button" className="btn btn-filled state-layer" onClick={() => run(enablePush)} disabled={busy}><Icon name="notifications_active" />{busy ? 'Turning on…' : 'Turn on'}</button>}
        {status === 'on' && <>
          <button type="button" className="btn btn-outlined state-layer" onClick={test} disabled={busy}><Icon name="send" />Send test</button>
          <button type="button" className="btn btn-text state-layer" onClick={() => run(disablePush)} disabled={busy}>Turn off</button>
        </>}
        {status === 'install' && isIos() && <span className="body-small text-variant">Needs iOS 16.4 or later.</span>}
      </span>
    </div>
  );
}
