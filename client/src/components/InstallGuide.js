import React, { useEffect, useState } from 'react';
import { Dialog, Icon } from './ui';

/* "Get the app" card for the landing page, plus a step-by-step guide with drawn screens per device. */

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const detectDevice = () => {
  const ua = window.navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'computer';
};

// The browser's own install prompt (Chrome / Edge / Android), captured once for the whole page.
let deferredPrompt = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredPrompt = event; listeners.forEach(fn => fn(event)); });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; listeners.forEach(fn => fn(null)); });
}
const useInstallPrompt = () => {
  const [prompt, setPrompt] = useState(deferredPrompt);
  useEffect(() => { listeners.add(setPrompt); return () => listeners.delete(setPrompt); }, []);
  return prompt;
};

const DEVICES = [
  { value: 'ios', label: 'iPhone / iPad', icon: 'phone_iphone' },
  { value: 'android', label: 'Android', icon: 'phone_android' },
  { value: 'computer', label: 'Computer', icon: 'laptop_mac' }
];

/* ---------- Drawn screens (decorative; every step also has text) ---------- */
const AppIcon = ({ label = true }) => (
  <span className="ig-appicon"><img src="/icon-192.png" alt="" />{label && <small>keeptab</small>}</span>
);
const Tap = ({ className = '' }) => <span className={`ig-tap ${className}`} aria-hidden="true" />;

function PhoneScreen({ children, browser }) {
  return (
    <div className="ig-phone" aria-hidden="true">
      <span className="ig-notch" />
      {browser && <span className="ig-url"><Icon name="lock" size="11" />keeptab-omega.vercel.app</span>}
      <div className="ig-screen">{children}</div>
    </div>
  );
}
function Page() {
  return (
    <div className="ig-page">
      <span className="ig-line w60" /><span className="ig-line w80" />
      <span className="ig-block" /><span className="ig-line w40" />
    </div>
  );
}

const SCREENS = {
  // iPhone · Safari
  'ios-1': () => (
    <PhoneScreen browser>
      <Page />
      <div className="ig-toolbar">
        <Icon name="chevron_left" size="16" /><Icon name="chevron_right" size="16" />
        <span className="ig-hot"><Icon name="ios_share" size="18" /><Tap /></span>
        <Icon name="book" size="16" /><Icon name="filter_none" size="16" />
      </div>
    </PhoneScreen>
  ),
  'ios-2': () => (
    <PhoneScreen>
      <Page />
      <div className="ig-sheet">
        <span className="ig-sheet-row"><Icon name="content_copy" size="15" />Copy</span>
        <span className="ig-sheet-row"><Icon name="bookmark_add" size="15" />Add Bookmark</span>
        <span className="ig-sheet-row ig-hot-row"><Icon name="add_box" size="15" />Add to Home Screen<Tap className="right" /></span>
      </div>
    </PhoneScreen>
  ),
  'ios-3': () => (
    <PhoneScreen>
      <div className="ig-confirm">
        <span className="ig-confirm-bar"><span>Cancel</span><b>Add to Home Screen</b><span className="ig-hot-text">Add<Tap /></span></span>
        <span className="ig-confirm-app"><AppIcon label={false} /><span>keeptab<small>keeptab-omega.vercel.app</small></span></span>
      </div>
    </PhoneScreen>
  ),
  // Android · Chrome
  'android-1': () => (
    <PhoneScreen>
      <span className="ig-url ig-url-chrome"><Icon name="lock" size="11" />keeptab-omega.vercel.app<span className="ig-hot ig-dots"><Icon name="more_vert" size="16" /><Tap /></span></span>
      <Page />
    </PhoneScreen>
  ),
  'android-2': () => (
    <PhoneScreen>
      <Page />
      <div className="ig-menu">
        <span className="ig-sheet-row"><Icon name="add" size="15" />New tab</span>
        <span className="ig-sheet-row"><Icon name="history" size="15" />History</span>
        <span className="ig-sheet-row ig-hot-row"><Icon name="install_mobile" size="15" />Install app<Tap className="right" /></span>
        <span className="ig-sheet-row"><Icon name="settings" size="15" />Settings</span>
      </div>
    </PhoneScreen>
  ),
  'android-3': () => (
    <PhoneScreen>
      <Page />
      <div className="ig-modal">
        <AppIcon label={false} />
        <b>Install app?</b>
        <small>keeptab</small>
        <span className="ig-modal-actions"><span>Cancel</span><span className="ig-hot-text">Install<Tap /></span></span>
      </div>
    </PhoneScreen>
  ),
  // Computer · Chrome / Edge
  'computer-1': () => (
    <div className="ig-laptop" aria-hidden="true">
      <span className="ig-url ig-url-desk"><Icon name="lock" size="11" />keeptab-omega.vercel.app<span className="ig-hot ig-install"><Icon name="install_desktop" size="15" /><Tap /></span></span>
      <div className="ig-screen"><Page /></div>
    </div>
  ),
  'computer-2': () => (
    <div className="ig-laptop" aria-hidden="true">
      <span className="ig-url ig-url-desk"><Icon name="lock" size="11" />keeptab-omega.vercel.app</span>
      <div className="ig-screen">
        <Page />
        <div className="ig-modal ig-modal-desk">
          <b>Install app?</b>
          <span className="ig-confirm-app"><AppIcon label={false} /><span>keeptab<small>keeptab-omega.vercel.app</small></span></span>
          <span className="ig-modal-actions"><span className="ig-hot-text ig-filled">Install<Tap /></span><span>Cancel</span></span>
        </div>
      </div>
    </div>
  ),
  done: () => (
    <PhoneScreen>
      <div className="ig-home">
        {Array.from({ length: 7 }, (_, index) => <span key={index} className="ig-home-icon" />)}
        <span className="ig-hot ig-home-app"><AppIcon /><Tap /></span>
      </div>
    </PhoneScreen>
  ),
  'done-computer': () => (
    <div className="ig-laptop" aria-hidden="true">
      <div className="ig-screen ig-desktop">
        <span className="ig-window"><span className="ig-window-bar"><img src="/icon-192.png" alt="" />keeptab</span><Page /></span>
        <span className="ig-dock"><span /><span /><span className="ig-hot ig-dock-app"><img src="/icon-192.png" alt="" /><Tap /></span><span /></span>
      </div>
    </div>
  )
};

const STEPS = {
  ios: [
    { screen: 'ios-1', title: 'Tap Share', text: <>Open this page in <b>Safari</b>, then tap the <Icon name="ios_share" size="16" /> <b>Share</b> button in the bar.</> },
    { screen: 'ios-2', title: 'Add to Home Screen', text: <>Scroll the list and tap <b>Add to Home Screen</b>.</> },
    { screen: 'ios-3', title: 'Tap Add', text: <>Check the name says keeptab, then tap <b>Add</b> in the top corner.</> },
    { screen: 'done', title: 'Open it from your Home Screen', text: <>Open keeptab from the new icon and tap <b>Turn on</b> to get daily reminders.</> }
  ],
  android: [
    { screen: 'android-1', title: 'Open the menu', text: <>In <b>Chrome</b>, tap the <Icon name="more_vert" size="16" /> menu at the top right.</> },
    { screen: 'android-2', title: 'Tap Install app', text: <>Tap <b>Install app</b> (on some phones it says <b>Add to Home screen</b>).</> },
    { screen: 'android-3', title: 'Confirm', text: <>Tap <b>Install</b>. keeptab appears with your other apps.</> },
    { screen: 'done', title: 'Open it and turn on reminders', text: <>Open keeptab from its icon and tap <b>Turn on</b> to get daily reminders.</> }
  ],
  computer: [
    { screen: 'computer-1', title: 'Click the install icon', text: <>In <b>Chrome</b> or <b>Edge</b>, click <Icon name="install_desktop" size="16" /> at the right of the address bar.</> },
    { screen: 'computer-2', title: 'Click Install', text: <>Click <b>Install</b>. On a Mac with Safari: <b>File → Add to Dock</b>.</> },
    { screen: 'done-computer', title: 'Open it like any app', text: <>keeptab opens in its own window, from your dock, Start menu or desktop.</> }
  ]
};

export function InstallGuideDialog({ onClose }) {
  const [device, setDevice] = useState(detectDevice);
  const prompt = useInstallPrompt();
  const steps = STEPS[device];
  const installNow = async () => {
    if (!prompt) return;
    prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') onClose();
  };

  return (
    <Dialog wide="xl" icon="install_mobile" title="Add keeptab to your Home Screen" description="It's free and takes about 20 seconds. Pick your device to see how." onClose={onClose}
      actions={<>
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={onClose}>Done</button>
        {prompt && device !== 'ios' && <button type="button" className="btn btn-filled state-layer" onClick={installNow}><Icon name="download" />Install now</button>}
      </>}
    >
      <div className="ig-devices" role="radiogroup" aria-label="Your device">
        {DEVICES.map(item => (
          <button key={item.value} type="button" role="radio" aria-checked={device === item.value} className={`ig-device state-layer${device === item.value ? ' selected' : ''}`} onClick={() => setDevice(item.value)}>
            <Icon name={item.icon} />{item.label}
          </button>
        ))}
      </div>
      {prompt && device !== 'ios' && <p className="ig-fast"><Icon name="bolt" size="18" />Your browser can install keeptab in one click: use <b>Install now</b> below.</p>}
      <ol className={`ig-steps cols-${steps.length}`} role="list">
        {steps.map((step, index) => {
          const Screen = SCREENS[step.screen];
          return (
            <li key={step.screen} className="ig-step">
              <div className="ig-visual"><Screen /></div>
              <span className="ig-num" aria-hidden="true">{index + 1}</span>
              <h3 className="ig-step-title"><span className="visually-hidden">Step {index + 1}: </span>{step.title}</h3>
              <p className="ig-step-text">{step.text}</p>
            </li>
          );
        })}
      </ol>
      {device === 'ios' && <p className="ig-note"><Icon name="info" size="18" />Use Safari: other iPhone browsers can’t add apps to the Home Screen. Daily reminder notifications need iOS 16.4 or later.</p>}
    </Dialog>
  );
}

/** Landing page card: "Get the app, free" with one big button that opens the guide. */
export default function InstallCard() {
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => { setInstalled(isStandalone()); }, []);
  if (installed) return null;
  return (
    <>
      <aside className="ig-card" aria-labelledby="ig-card-title">
        <span className="ig-card-icon" aria-hidden="true"><Icon name="smartphone" /></span>
        <span className="ig-card-text">
          <strong id="ig-card-title">Get the app, free</strong>
          <span>One tap from your Home Screen, works offline, and reminds you to check in every day.</span>
        </span>
        <button type="button" className="ig-card-btn" onClick={() => setOpen(true)}><Icon name="add_box" />Add to Home Screen</button>
      </aside>
      {open && <InstallGuideDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** Icon-only "Get the app" button fixed to the side of the screen; it appears once the visitor scrolls. */
export function InstallFab() {
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [installed] = useState(isStandalone);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 160);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  if (installed) return null;
  return (
    <>
      <button type="button" className={`ig-fab${show ? ' show' : ''}`} onClick={() => setOpen(true)} aria-label="Get the app, free: add keeptab to your Home Screen" title="Get the app, free" tabIndex={show ? 0 : -1}>
        <Icon name="install_mobile" />
        <span className="ig-fab-label">Get the app, free</span>
        <span className="ig-fab-dot" aria-hidden="true" />
      </button>
      {open && <InstallGuideDialog onClose={() => setOpen(false)} />}
    </>
  );
}
