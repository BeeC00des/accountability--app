import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, Icon } from './ui';

/* "Get the app" card for the landing page, plus a step-by-step guide with drawn screens per device. */

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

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
  { value: 'ios', label: 'iPhone', more: ' / iPad', icon: 'phone_iphone' },
  { value: 'android', label: 'Android', icon: 'phone_android' },
  { value: 'computer', label: 'Computer', icon: 'laptop_mac' }
];

/** The visitor's own device, so the guide opens on the right steps. iPads report themselves as a Mac with touch. */
const detectDevice = () => {
  const ua = window.navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1)) return 'ios';
  return 'computer';
};

const NOTES = {
  ios: 'Use Safari. Reminders need iOS 16.4 or later.',
  android: 'Use Chrome or Samsung Internet.',
  computer: 'Works in Chrome, Edge and Safari on Mac.'
};

const BENEFITS = [
  { icon: 'storefront', text: 'No app store' },
  { icon: 'notifications_active', text: 'Daily reminders' },
  { icon: 'fullscreen', text: 'Full screen' }
];

/** How many steps fit side by side: 1 on phones, 2 on tablets, all of them (no swiping) on larger screens. */
const perViewFor = () => {
  if (window.matchMedia?.('(max-width: 640px)').matches) return 1;
  if (window.matchMedia?.('(max-width: 899px)').matches) return 2;
  return 0;
};
const usePerView = () => {
  const [perView, setPerView] = useState(perViewFor);
  useEffect(() => {
    const onResize = () => setPerView(perViewFor());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return perView;
};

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
    { screen: 'ios-1', title: 'Tap Share', text: <>In Safari, tap <Icon name="ios_share" size="16" />.</> },
    { screen: 'ios-2', title: 'Add to Home Screen', text: <>Find it in the list.</> },
    { screen: 'ios-3', title: 'Tap Add', text: <>Top right corner.</> },
    { screen: 'done', title: 'Open keeptab', text: <>Then turn on reminders.</> }
  ],
  android: [
    { screen: 'android-1', title: 'Tap the menu', text: <>In Chrome, tap <Icon name="more_vert" size="16" />.</> },
    { screen: 'android-2', title: 'Install app', text: <>Or “Add to Home screen”.</> },
    { screen: 'android-3', title: 'Tap Install', text: <>Confirm it.</> },
    { screen: 'done', title: 'Open keeptab', text: <>Then turn on reminders.</> }
  ],
  computer: [
    { screen: 'computer-1', title: 'Click install', text: <>In the address bar, Chrome or Edge.</> },
    { screen: 'computer-2', title: 'Click Install', text: <>Safari on Mac: File → Add to Dock.</> },
    { screen: 'done-computer', title: 'Open keeptab', text: <>It opens in its own window.</> }
  ]
};

export function InstallGuideDialog({ onClose }) {
  const [device, setDevice] = useState(detectDevice);
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const prompt = useInstallPrompt();
  const perView = usePerView();
  const steps = STEPS[device];
  const swipe = perView > 0;
  const last = swipe ? Math.max(0, steps.length - perView) : 0;
  const canInstall = prompt && device !== 'ios';

  const installNow = async () => {
    if (!prompt) return;
    prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') onClose();
  };

  const goTo = useCallback(target => {
    const list = listRef.current;
    const item = list?.children[target];
    if (!item) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: item.offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
    setIndex(target);
  }, []);

  // Follow the visitor's own swipes.
  const onScroll = () => {
    const list = listRef.current;
    if (!list || !swipe) return;
    const width = list.children[0]?.getBoundingClientRect().width || 1;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    setIndex(Math.min(last, Math.max(0, Math.round(list.scrollLeft / (width + gap)))));
  };

  // A new device starts again from step 1.
  useEffect(() => { setIndex(0); listRef.current?.scrollTo({ left: 0 }); }, [device, perView]);

  const actions = swipe
    ? (
      <>
        {index > 0
          ? <button type="button" className="btn btn-text state-layer" onClick={() => goTo(index - 1)}><Icon name="arrow_back" />Back</button>
          : <button type="button" className="btn btn-text state-layer" onClick={onClose}>Not now</button>}
        <span className="spacer" />
        {canInstall && index === last && <button type="button" className="btn btn-tonal state-layer" onClick={installNow}><Icon name="download" />Install now</button>}
        {index < last
          ? <button type="button" className="btn btn-filled state-layer" onClick={() => goTo(index + 1)}>Next<Icon name="arrow_forward" /></button>
          : <button type="button" className="btn btn-filled state-layer" onClick={onClose}><Icon name="check" />Got it</button>}
      </>
    )
    : (
      <>
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={onClose}>Done</button>
        {canInstall && <button type="button" className="btn btn-filled state-layer" onClick={installNow}><Icon name="download" />Install now</button>}
      </>
    );

  return (
    <Dialog wide="xl" icon="install_mobile" title="Add keeptab to your Home Screen" description="Free, and takes 20 seconds." onClose={onClose} actions={actions}>
      <ul className="ig-benefits" role="list">
        {BENEFITS.map(item => <li key={item.text}><Icon name={item.icon} size="16" />{item.text}</li>)}
      </ul>
      <div className="ig-devices" role="radiogroup" aria-label="Your device">
        {DEVICES.map(item => (
          <button key={item.value} type="button" role="radio" aria-checked={device === item.value} className={`ig-device state-layer${device === item.value ? ' selected' : ''}`} onClick={() => setDevice(item.value)}>
            <Icon name={item.icon} /><span>{item.label}{item.more && <span className="ig-device-more">{item.more}</span>}</span>
          </button>
        ))}
      </div>
      {canInstall && <p className="ig-fast"><Icon name="bolt" size="18" /><span>Or install in one tap with <b>Install now</b>.</span></p>}
      <ol ref={listRef} className={`ig-steps cols-${steps.length}${swipe ? ' swipe' : ''}`} role="list" onScroll={onScroll} aria-label={`${steps.length} steps`}>
        {steps.map((step, stepIndex) => {
          const Screen = SCREENS[step.screen];
          const hidden = swipe && (stepIndex < index || stepIndex >= index + perView);
          return (
            <li key={step.screen} className="ig-step" aria-hidden={hidden || undefined}>
              <div className="ig-visual"><Screen /></div>
              <span className="ig-num" aria-hidden="true">{stepIndex + 1}</span>
              <h3 className="ig-step-title"><span className="visually-hidden">Step {stepIndex + 1} of {steps.length}: </span>{step.title}</h3>
              <p className="ig-step-text">{step.text}</p>
            </li>
          );
        })}
      </ol>
      {swipe && last > 0 && (
        <div className="ig-pager" role="group" aria-label="Steps">
          {Array.from({ length: last + 1 }, (_, dot) => (
            <button key={dot} type="button" className={`ig-pager-dot${dot === index ? ' on' : ''}`} onClick={() => goTo(dot)} aria-label={perView === 1 ? `Step ${dot + 1}` : `Steps ${dot + 1} and ${dot + 2}`} aria-current={dot === index ? 'step' : undefined} />
          ))}
        </div>
      )}
      <p className="ig-note"><Icon name="info" size="18" /><span>{NOTES[device]}</span></p>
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

/** Icon-only "Get the app" button fixed to the side of the screen: always shown on phones, slides in on scroll on larger screens. */
export function InstallFab() {
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(false);
  const [installed] = useState(isStandalone);
  useEffect(() => {
    // Phones and tablets always see it; on a laptop it slides in once the visitor scrolls.
    const small = window.matchMedia?.('(max-width: 767px)');
    const onScroll = () => setShow(Boolean(small?.matches) || window.scrollY > 160);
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
