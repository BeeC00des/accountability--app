import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Icon } from './ui';

/*
 * A 2-minute guided walkthrough. New members are asked first; if they say yes, a pointer
 * moves from feature to feature (switching pages as needed). It can be replayed any time
 * from the account menu, which fires the `keeptab:tour` window event.
 */
export const TOUR_EVENT = 'keeptab:tour';
const NEW_MEMBER_DAYS = 14;
const OFFSET = 56; // room between the highlight and the card for the pointer bubble

// `target`: CSS selector(s); `nav:/path` = that page's sidebar / tab-bar link; `a|b` = try a, then b.
// `click`: something to press first (e.g. open a tab). No target = centred card.
const STEPS = [
  // Vision board
  { path: '/board', target: 'nav:/board', icon: 'auto_awesome_mosaic', title: 'Your vision board', body: 'This is home. Fill it with pictures and words for the year you want, so you see your "why" every day.' },
  { path: '/board', target: '.vision-add-actions', icon: 'image_search', title: 'Add pictures and words', body: 'Find images to search photos (Travel, Fitness, Family…), Upload your own, or Add words you want to live by.' },
  { path: '/board', target: '.vision-page .header-actions .btn-filled', icon: 'add', title: 'More boards', body: 'Add vision board starts a new board for a year, a half (H1/H2) or a quarter (Q1–Q4).' },
  // Goals (Todo)
  { path: '/goals', target: 'nav:/goals', icon: 'checklist', title: 'Todo: your goals', body: 'Every goal you are working on lives here, with its steps, streak and progress.' },
  { path: '/goals', target: '.page-header .btn-filled|.empty-state .btn-filled', icon: 'flag', title: 'Add a goal', body: 'Tap this button to add a goal. Give it a name, choose Daily or Weekly check-ins, then break it into small steps you can finish today.' },
  { path: '/goals', target: '.goal-card|.empty-state', icon: 'task_alt', title: 'Check in and tick off steps', body: 'Each goal card has a Check in button. Tick steps off as you finish them: a check-in earns 10 XP and each step 5 XP.' },
  // Daily check-in
  { path: '/today', target: 'nav:/today', icon: 'event_note', title: 'Goal Logs: your day', body: 'Open this every day. It shows today’s plan, what is left to check in and your reminders.' },
  { path: '/today', target: '.slide-cta', icon: 'keyboard_double_arrow_right', title: 'Check in every day', body: 'Slide here to check in. One check-in or finished step a day keeps your 🔥 streak alive. Aim for your first 30 days.' },
  { path: '/today', target: '.month-card', icon: 'local_fire_department', title: 'Your streak and month', body: 'See this month’s check-ins, your streak and how many days you have shown up this year. Tap the counter to open your year.' },
  // Friends
  { path: '/friends', target: 'nav:/friends', icon: 'group', title: 'Friends: your circle', body: 'Accountability works better together. Friends see how you are doing and can nudge or cheer you on.' },
  { path: '/friends', click: '#tab-add', target: '.search-form', icon: 'person_search', title: 'Add a friend', body: 'Type a friend’s email or friend code and tap Search, then Add friend. They get a request, and once they accept you are connected.' },
  { path: '/friends', click: '#tab-add', target: '.invite-card', icon: 'qr_code_2', title: 'Or share your code', body: 'Copy or share your friend code. Send it to a friend: when they enter it, a friend request comes straight to you.' },
  // Challenges
  { path: '/challenge', target: '.page-header .header-actions .btn-filled', icon: 'sports_score', title: 'Challenge a friend', body: 'Pick a friend, a goal idea and a length (3, 7, 14 or 30 days). Win by most XP or most check-ins, and add a fun reward. Add a friend first to unlock this.' },
  { path: '/challenge', target: '.xp-legend|.tabs', icon: 'leaderboard', title: 'Climb the leaderboard', body: 'Check-ins (+10), steps (+5) and challenge wins (+25) earn XP. See who leads this week, this month or all time.' },
  // Reminders + finish
  { path: '/inbox', target: 'nav:/inbox|.bell-btn', icon: 'notifications', title: 'Daily reminders, then you’re set!', body: 'Your daily check-in reminders and friends’ nudges arrive here. Change the times in Profile → Reminder settings. Replay this tour any time from your profile menu.' }
];

const storageKey = user => `keeptab-tour-${user?._id || user?.id || 'me'}`;
const readAnswer = user => { try { return window.localStorage.getItem(storageKey(user)); } catch { return null; } };
const saveAnswer = (user, value) => { try { window.localStorage.setItem(storageKey(user), value); } catch { /* private mode */ } };

const visible = element => {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden';
};
const findOne = target => {
  const candidates = target.startsWith('nav:')
    ? [...document.querySelectorAll(`.sidebar-item[href="${target.slice(4)}"], .tab-bar-item[href="${target.slice(4)}"]`)]
    : [...document.querySelectorAll(target)];
  return candidates.find(visible) || null;
};
const findTarget = target => {
  if (!target) return null;
  for (const option of target.split('|')) {
    const element = findOne(option.trim());
    if (element) return element;
  }
  return null;
};
const sameRect = (a, b) => a && b && ['top', 'left', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) < 0.5);

/** Where the card and pointer go, given the highlighted box. */
const place = (rect, card) => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(340, vw - 24);
  const height = card?.offsetHeight || 190;
  if (!rect) return { card: { left: (vw - width) / 2, top: Math.max(12, (vh - height) / 2), width }, pointer: null };
  const clampX = x => Math.min(Math.max(12, x), vw - width - 12);
  const clampY = y => Math.min(Math.max(12, y), vh - height - 12);
  // Beside the target when there's room (e.g. the sidebar), otherwise below, otherwise above.
  if (rect.right + OFFSET + width + 12 <= vw && rect.left < vw / 2) {
    return { card: { left: rect.right + OFFSET, top: clampY(rect.top + rect.height / 2 - 40), width }, pointer: { side: 'left', x: rect.right + 2, y: rect.top + rect.height / 2 } };
  }
  if (rect.bottom + OFFSET + height + 12 <= vh) {
    return { card: { left: clampX(rect.left + rect.width / 2 - width / 2), top: rect.bottom + OFFSET, width }, pointer: { side: 'top', x: rect.left + rect.width / 2, y: rect.bottom + 2 } };
  }
  return { card: { left: clampX(rect.left + rect.width / 2 - width / 2), top: Math.max(12, rect.top - OFFSET - height), width }, pointer: { side: 'bottom', x: rect.left + rect.width / 2, y: rect.top - 2 } };
};

export default function AppTour() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [asking, setAsking] = useState(false);
  const [step, setStep] = useState(-1); // -1 = not running
  const [rect, setRect] = useState(null);
  const [searching, setSearching] = useState(false);
  const cardRef = useRef(null);
  const [, forceLayout] = useState(0);
  const running = step >= 0;
  const current = running ? STEPS[step] : null;

  // Ask brand-new members once, shortly after they arrive.
  useEffect(() => {
    if (!user || readAnswer(user)) return undefined;
    const joined = user.createdAt ? new Date(user.createdAt).getTime() : Date.now();
    if (Date.now() - joined > NEW_MEMBER_DAYS * 864e5) return undefined;
    const timer = setTimeout(() => setAsking(true), 1200);
    return () => clearTimeout(timer);
  }, [user]);

  // "Take a tour" links (e.g. the welcome email) open /board?tour=1: start straight away, then tidy the address.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!user || params.get('tour') !== '1') return;
    params.delete('tour');
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : '' }, { replace: true });
    setAsking(false);
    setStep(0);
  }, [user, location.search, location.pathname, navigate]);

  // Replay from the account menu.
  useEffect(() => {
    const start = () => { setAsking(false); setStep(0); };
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, []);

  const finish = useCallback(value => {
    saveAnswer(user, value);
    setStep(-1);
    setAsking(false);
    setRect(null);
  }, [user]);

  // Go to the step's page, then wait (briefly) for its target to appear.
  useEffect(() => {
    if (!current) return undefined;
    if (current.path && location.pathname !== current.path) { navigate(current.path); return undefined; }
    if (!current.target) { setRect(null); setSearching(false); return undefined; }
    let cancelled = false;
    let tries = 0;
    setSearching(true);
    if (current.click) document.querySelector(current.click)?.click();
    const look = () => {
      if (cancelled) return;
      const element = findTarget(current.target);
      if (element) {
        element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
        setSearching(false);
        return;
      }
      tries += 1;
      if (tries > 25) { setSearching(false); setRect(null); return; } // not on this screen: show the card centred
      setTimeout(look, 120);
    };
    look();
    return () => { cancelled = true; };
  }, [current, location.pathname, navigate]);

  // Follow the target while it moves (smooth scroll, resize, layout shifts).
  useEffect(() => {
    if (!current?.target || searching) return undefined;
    let frame;
    const track = () => {
      const element = findTarget(current.target);
      const box = element ? element.getBoundingClientRect() : null;
      const next = box ? { top: box.top, left: box.left, width: box.width, height: box.height, right: box.right, bottom: box.bottom } : null;
      setRect(previous => (sameRect(previous, next) || (!previous && !next) ? previous : next));
      frame = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(frame);
  }, [current, searching]);

  // Re-place once the card has its real height; keep focus on the card for keyboard and screen-reader users.
  useLayoutEffect(() => { if (running) forceLayout(value => value + 1); }, [running, step, rect]);
  useEffect(() => { if (running) cardRef.current?.focus({ preventScroll: true }); }, [running, step]);

  const next = useCallback(() => {
    if (step < STEPS.length - 1) { setStep(value => value + 1); return; }
    finish('done');
    navigate('/board');
  }, [step, finish, navigate]);
  const back = useCallback(() => setStep(value => Math.max(0, value - 1)), []);

  useEffect(() => {
    if (!running) return undefined;
    const onKey = event => {
      if (event.key === 'Escape') finish('skipped');
      else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, next, back, finish]);

  if (asking && !running) {
    return (
      <div className="tour-ask" role="dialog" aria-labelledby="tour-ask-title" aria-describedby="tour-ask-text">
        <span className="tour-ask-icon" aria-hidden="true"><Icon name="touch_app" /></span>
        <div className="tour-ask-copy">
          <h2 id="tour-ask-title" className="title-medium">Want a 2-minute walkthrough?</h2>
          <p id="tour-ask-text" className="body-small text-variant">A pointer shows you how to build your board, add goals, invite friends and start a challenge.</p>
        </div>
        <div className="tour-ask-actions">
          <button type="button" className="btn btn-text state-layer" onClick={() => finish('skipped')}>No thanks</button>
          <button type="button" className="btn btn-filled state-layer" onClick={() => { setAsking(false); setStep(0); }}><Icon name="play_arrow" />Show me around</button>
        </div>
      </div>
    );
  }

  if (!running) return null;
  const layout = place(current.target && !searching ? rect : null, cardRef.current);
  const pad = 6;
  const last = step === STEPS.length - 1;

  return (
    <div className="tour-layer">
      {rect && current.target && !searching
        ? <div className="tour-spot" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} aria-hidden="true" />
        : <div className="tour-dim" aria-hidden="true" />}
      {layout.pointer && (
        <span className={`tour-pointer from-${layout.pointer.side}`} style={{ top: layout.pointer.y, left: layout.pointer.x }} aria-hidden="true">
          <Icon name="arrow_back" />
        </span>
      )}
      <div
        ref={cardRef}
        className="tour-card"
        style={{ top: layout.card.top, left: layout.card.left, width: layout.card.width }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
      >
        <div className="tour-card-head">
          <span className="tour-card-icon" aria-hidden="true"><Icon name={current.icon} /></span>
          <span className="label-medium text-variant" aria-live="polite">Step {step + 1} of {STEPS.length}</span>
          <button type="button" className="icon-btn state-layer tour-close" onClick={() => finish('skipped')} aria-label="Close the walkthrough"><Icon name="close" /></button>
        </div>
        <h2 id="tour-title" className="title-medium">{current.title}</h2>
        <p id="tour-body" className="body-medium text-variant">{current.body}</p>
        <div className="tour-progress" aria-hidden="true"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
        <div className="tour-actions">
          {!last && <button type="button" className="btn btn-text state-layer" onClick={() => finish('skipped')}>Skip</button>}
          <span className="tour-actions-spacer" />
          {step > 0 && <button type="button" className="btn btn-outlined state-layer" onClick={back}>Back</button>}
          <button type="button" className="btn btn-filled state-layer" onClick={next}>{last ? 'Start my board' : 'Next'}{!last && <Icon name="arrow_forward" />}</button>
        </div>
      </div>
    </div>
  );
}
