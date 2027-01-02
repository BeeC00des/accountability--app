import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { Avatar, Icon } from '../components/ui';
import SiteFooter from '../components/SiteFooter';
import { InstallFab } from '../components/InstallGuide';
import './Landing.css';

/*
 * Public landing page.
 * Header: floating pill navigation. Body: calm pastel cards and phone previews.
 * Story: picture the year → plan it → show up daily → bring friends → get help.
 * Section titles use two colours: the closing phrase takes the theme colour.
 * Copy is in British English.
 */

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#compete', label: 'Challenge' }
];

/** Two-colour title: `lead` in the label colour, `accent` in the theme colour, optional marker underline. */
const Title = ({ as: Tag = 'h2', id, lead, accent, tail = '', className = 'lt-h2', underline = false }) => (
  <Tag id={id} className={className}>
    {lead}{' '}
    <span className={`lt-accent${underline ? ' lt-swoosh' : ''}`}>
      {accent}
      {underline && <svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true"><path d="M3 10 C 50 3, 120 2, 197 7" /></svg>}
    </span>
    {tail}
  </Tag>
);

const Eyebrow = ({ children }) => <p className="lt-eyebrow">{children}</p>;

const STORY_INTERVAL = 5000; // ms each How-it-works card stays before swiping left
const STORY = [
  { id: 'imagine', tab: 'Picture it', icon: 'auto_awesome', tone: 'pink', title: 'See the year before you live it', text: 'Choose a year, a half or a quarter, then fill a board with the words and pictures of the life you’re working towards.' },
  { id: 'inspire', tab: 'Get inspired', icon: 'photo_library', tone: 'lavender', title: 'Borrow ideas from anywhere', text: 'Browse hand-picked Pinterest boards, paste a pin you’ve saved or upload your own photos. Print it for the wall or set it as your wallpaper.' },
  { id: 'act', tab: 'Act on it', icon: 'bolt', tone: 'accent', title: 'Big goals, small steps', text: 'Turn any picture into a goal and break it into steps small enough to do today. Finish one and the day counts towards your streak.' }
];

const FEATURES_LEFT = [
  { icon: 'auto_awesome_mosaic', title: 'Vision boards', text: 'One board for the year, a half or a quarter, with your words, photos and pins in one place.' },
  { icon: 'print', title: 'Print & wallpaper', text: 'Download a 300 dpi A4 print, a 4K desktop wallpaper or a lock screen for your phone.' },
  { icon: 'flag', title: 'Goals & steps', text: 'Daily or weekly goals with check-ins, moods, private notes and bite-sized steps.' }
];
const FEATURES_RIGHT = [
  { icon: 'local_fire_department', title: 'Streaks that stick', text: 'Finish one step or check in once, and the day counts. Miss a day and the counter starts again.' },
  { icon: 'group', title: 'Friends who nudge', text: 'Share goals, send a nudge or a cheer, and see who has shown up today.' },
  { icon: 'palette', title: 'Make it yours', text: 'Light and dark mode plus theme colours, so the app feels like your own space.' }
];

// Illustrative examples of who the app is for. These are not customer reviews.
/* Soft UI "tap" made with Web Audio: no file to download, quiet, and skipped if audio isn't available. */
let tapAudio = null;
const SOUND_KEY = 'keeptab-landing-sound';
let soundOn = typeof window === 'undefined' || window.localStorage?.getItem(SOUND_KEY) !== 'off';
const playTap = () => {
  if (!soundOn) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    tapAudio = tapAudio || new AudioCtx();
    if (tapAudio.state === 'suspended') tapAudio.resume();
    const now = tapAudio.currentTime;
    const osc = tapAudio.createOscillator();
    const gain = tapAudio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain).connect(tapAudio.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  } catch { /* sound is optional */ }
};

/* Check-in phone: the moods light up one after another with the tap sound, and the title cheers you on. */
const MOODS = ['😞', '😐', '🙂', '😄', '🤩'];
const CHEERS = ['Check in', 'Lock in', 'Show up', 'Goal getter', 'Pace setter'];
function CheckinMock() {
  const box = useRef(null);
  const [mood, setMood] = useState(3);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = box.current;
    if (!node || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const last = mood === MOODS.length - 1;
    const timer = setTimeout(() => { playTap(); setMood(last ? 0 : mood + 1); }, last ? 2600 : 1300);
    return () => clearTimeout(timer);
  }, [mood, visible]);
  return (
    <div ref={box} className="lt-checkin">
      <SoundToggle />
      <span className="lt-close" aria-hidden="true"><Icon name="close" /></span>
      <strong key={mood} className="lt-cheer" aria-hidden="true">{CHEERS[mood]}</strong>
      <span className="lt-progress" aria-hidden="true"><span style={{ width: `${(mood + 1) * 20}%` }} /></span>
      <span className="lt-caps" aria-hidden="true">How did today go?</span>
      <span className="lt-wave" aria-hidden="true" />
      <span className="lt-moods" aria-hidden="true">{MOODS.map((item, index) => <span key={index === mood ? `${item}-on` : item} className={index === mood ? 'on lt-tapped' : ''}>{item}</span>)}</span>
      <span className="lt-note" aria-hidden="true"><Icon name="info" />Every check-in keeps your streak alive</span>
    </div>
  );
}

/* Header speaker button: turns the tap sounds on or off, remembered on this device. */
function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  const toggle = () => {
    const next = !on;
    soundOn = next;
    setOn(next);
    try { window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
    if (next) playTap();
  };
  return (
    <button type="button" className={`lt-sound${on ? '' : ' off'}`} onClick={toggle} aria-pressed={!on} aria-label={on ? 'Mute sounds' : 'Turn sounds on'} title={on ? 'Mute sounds' : 'Sounds off'}>
      <Icon name={on ? 'volume_up' : 'volume_off'} />
    </button>
  );
}

const PEOPLE = [
  { name: 'Ada Runner', role: 'The runner', text: 'Ada is training for her first 10 km. A finish-line photo sits on her board, three runs a week are her steps, and her sister gets a nudge whenever she skips one.', spot: 'p1' },
  { name: 'Kemi Saver', role: 'The saver', text: 'Kemi is saving for Lisbon. She checks in every payday, her streak keeps her honest, and a friendly challenge with a colleague keeps it fun.', spot: 'p2' },
  { name: 'Tunde Reader', role: 'The reader', text: 'Tunde wants to read 24 books this year. Twenty pages a day is his step, and his friends can see when he’s checked in.', spot: 'p3' },
  { name: 'Zara Founder', role: 'The founder', text: 'Zara keeps a quarter board for her start-up and books a mentor through Community whenever the plan stalls.', spot: 'p4' },
  { name: 'Toni Mover', role: 'The mover', text: 'Toni made a half-year board for his move abroad. Small weekly steps turn a daunting list into something he can actually do.', spot: 'p5' },
  { name: 'Lola Calm', role: 'The calm seeker', text: 'Lola’s board is all words: “Rest, slow mornings, no phone at dinner.” A daily check-in with a mood keeps her gentle with herself.', spot: 'p6' }
];

const LEADERS = [
  { name: 'Amara', xp: 185, streak: 12, me: false },
  { name: 'You', xp: 160, streak: 9, me: true },
  { name: 'Tunde', xp: 120, streak: 5, me: false }
];

/* A scripted week, played on a loop: Tunde starts fast, then Amara climbs past him and You overtakes too.
   Each row is [Amara, You, Tunde]; the last row is the final standings above. */
const RACE = [
  [40, 34, 52], [54, 46, 76], [70, 62, 94], [92, 80, 106],
  [118, 104, 112], [146, 126, 116], [166, 146, 118], [185, 160, 120]
];
const RACE_STREAKS = [[9, 6, 4], [9, 7, 4], [10, 7, 5], [10, 7, 5], [11, 8, 5], [11, 8, 5], [12, 9, 5], [12, 9, 5]];
const MEDALS = ['🥇', '🥈', '🥉'];

/* Counts from the old value to the new one, like a price ticker. */
function TickNumber({ value }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return undefined;
    const began = performance.now();
    let frame;
    const step = now => {
      const t = Math.min(1, (now - began) / 700);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); from.current = value; };
  }, [value]);
  return <span className="lt-tick">{shown}</span>;
}

function LiveLeaderboard() {
  const box = useRef(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(reduced ? RACE.length - 1 : 0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = box.current;
    if (!node || !('IntersectionObserver' in window)) { setVisible(true); return undefined; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || !visible) return undefined;
    const last = step === RACE.length - 1;
    const timer = setTimeout(() => setStep(last ? 0 : step + 1), last ? 4200 : step === 0 ? 1200 : 1500);
    return () => clearTimeout(timer);
  }, [step, visible, reduced]);

  const xp = RACE[step];
  const previous = step === 0 ? null : RACE[step - 1];
  const order = LEADERS.map((_, index) => index).sort((a, b) => xp[b] - xp[a]);

  return (
    <div ref={box} className="lt-mini lt-leaders" aria-hidden="true">
      <div className="lt-mini-tabs"><span className="on">This week</span><span>Month</span><span>All time</span></div>
      <div className="lt-leader-board" style={{ '--rows': LEADERS.length }}>
        {LEADERS.map((item, index) => {
          const rank = order.indexOf(index);
          const gain = previous ? xp[index] - previous[index] : 0;
          const passed = previous && rank < [0, 1, 2].sort((a, b) => previous[b] - previous[a]).indexOf(index);
          return (
            <div key={item.name} className={`lt-leader${item.me ? ' me' : ''}${rank === 0 ? ' top' : ''}`} style={{ '--rank': rank }}>
              <span className="lt-leader-medal" key={`m${rank}`}>{MEDALS[rank]}</span>
              <span className="lt-leader-name">{item.name}{passed && <span key={`p${step}`} className="lt-leader-up">▲ {rank === 0 ? 'Top' : 'Up'}</span>}</span>
              <span className="lt-leader-streak">🔥 {RACE_STREAKS[step][index]}</span>
              <strong className="lt-leader-xp">
                {gain > 0 && <span key={`g${step}`} className="lt-coin-pop"><span className="lt-coin" />+{gain}</span>}
                <TickNumber value={xp[index]} /> XP
              </strong>
              {gain > 0 && <span key={`f${step}`} className="lt-leader-flash" />}
            </div>
          );
        })}
      </div>
      <p className="lt-leader-live"><span className="lt-live-dot" />Live · XP updates as friends check in</p>
    </div>
  );
}

const FAQ = [
  { q: 'Is keeptab free?', a: 'Yes. Vision boards, goals, streaks, friends and challenges are all free.' },
  { q: 'Do I need a Pinterest account?', a: 'No. Browse the featured gallery, paste any public pin link or upload your own pictures. If you do use Pinterest, you can add your own public boards too.' },
  { q: 'How do streaks work?', a: 'Finish at least one step or one check-in on a given day and that day counts. Your streak is the number of days in a row you’ve shown up.' },
  { q: 'Can I print my vision board or use it as a wallpaper?', a: 'Yes. Download a 300 dpi A4 print, a 4K desktop wallpaper, or a lock screen for your phone or tablet in one tap.' },
  { q: 'How does a challenge with a friend work?', a: 'Pick a friend, a start date and a length of up to 30 days. Whoever earns more XP from steps and check-ins in that time wins, and the reward is whatever you agree on.' },
  { q: 'Can I get help from a mentor, coach or therapist?', a: 'Yes. Tell us what you need in Community and we’ll help you find the right person. Members who invite friends can also earn a sponsored subscription.' }
];

/** A simple phone frame used for the product previews. */
function Phone({ children, className = '', dark = false }) {
  return (
    <div className={`lt-phone${dark ? ' dark' : ''} ${className}`}>
      <div className="lt-phone-screen">
        <div className="lt-phone-status"><span>9:41</span><span className="lt-island" /><span className="lt-phone-icons"><Icon name="signal_cellular_alt" /><Icon name="battery_full" /></span></div>
        {children}
      </div>
    </div>
  );
}

const PhoneAppBar = () => (
  <div className="lt-appbar">
    <span className="lt-appbar-brand"><span className="lt-ring" />keeptab</span>
    <Icon name="notifications" />
  </div>
);

const PhoneDock = () => (
  <div className="lt-dock"><span className="lt-dock-add"><Icon name="add" /></span><span className="lt-dock-me"><Icon name="person" /></span></div>
);

/** Browser window with the web app's Today page — neutral UI with touches of the theme colour. */
function WebAppMock({ year }) {
  const bars = [3, 5, 2, 6, 4, 7, 5];
  const nav = [['auto_awesome_mosaic', 'Vision board'], ['event_note', 'Goal Logs'], ['checklist', 'Todo'], ['group', 'Friends'], ['emoji_events', 'Challenge']];
  return (
    <div className="lt-browser">
      <div className="lt-browser-bar">
        <span className="lt-browser-dots"><span /><span /><span /></span>
        <span className="lt-browser-url"><Icon name="lock" />keeptab.app/today</span>
      </div>
      <div className="lt-web">
        <aside className="lt-web-side">
          <span className="lt-web-brand"><span className="lt-web-mark"><Icon name="local_fire_department" filled /></span>keeptab</span>
          <span className="lt-web-cta"><Icon name="add" />Add vision board</span>
          {nav.map(([icon, label]) => (
            <span key={label} className={`lt-web-nav${label === 'Goal Logs' ? ' on' : ''}`}><Icon name={icon} filled={label === 'Goal Logs'} />{label}</span>
          ))}
        </aside>
        <div className="lt-web-main">
          <div className="lt-web-hero">
            <span className="lt-web-date">Monday, 4 January</span>
            <strong>Ada, <em>you showed up</em> today.</strong>
            <span className="lt-web-pill">Review your goals<span><Icon name="keyboard_double_arrow_right" /></span></span>
          </div>
          <div className="lt-web-row">
            <div className="lt-web-card">
              <span className="lt-web-label">Streak</span>
              <strong><Icon name="local_fire_department" filled className="lt-web-flame" />9 days</strong>
            </div>
            <div className="lt-web-card">
              <span className="lt-web-label">{year} counter</span>
              <strong className="lt-web-flip"><span>4</span><span>8</span><small>/365</small></strong>
            </div>
          </div>
          <div className="lt-web-card lt-web-chart">
            <span className="lt-web-label">Check-ins this week</span>
            <span className="lt-web-bars">{bars.map((value, index) => <span key={index} style={{ height: `${(value / 7) * 100}%` }} className={index === 5 ? 'peak' : ''} />)}</span>
          </div>
        </div>
        <div className="lt-web-aside">
          <div className="lt-web-card lt-web-month"><strong>2/2</strong><span className="lt-web-label">check-ins today</span><span className="lt-web-chip">100% completion</span></div>
          <div className="lt-web-card lt-web-cal">
            {Array.from({ length: 21 }, (_, index) => <span key={index} className={[1, 2, 3, 5, 6, 8, 9, 10, 12, 13].includes(index) ? 'done' : index === 14 ? 'today' : ''} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Decorative zig-zag drawn behind the story cards. */
const Zigzag = () => (
  <svg className="lt-zigzag" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true"><path d="M40 300 L120 20 L170 220 L260 -10" /></svg>
);

function StoryPreview({ id, year }) {
  if (id === 'imagine') {
    return (
      <div className="lt-mini">
        <div className="lt-mini-head"><strong>My {year} vision</strong><span className="lt-select">Full year<Icon name="expand_more" /></span></div>
        <div className="lt-words">
          {['Strong', 'Calm', 'Consistent', 'Brave'].map(word => <span key={word}>{word}</span>)}
        </div>
        <div className="lt-mini-periods">{['Year', 'H1', 'H2', 'Q1'].map((period, index) => <span key={period} className={index === 0 ? 'on' : ''}>{period}</span>)}</div>
      </div>
    );
  }
  if (id === 'inspire') {
    return (
      <div className="lt-mini">
        <div className="lt-mini-tabs"><span className="on">Gallery</span><span>Paste a pin</span><span>Upload</span></div>
        <div className="lt-pins">
          {[['🏝️', 'tile-blue'], ['📚', 'tile-pink'], ['🧘', 'tile-green'], ['🏃', 'tile-yellow'], ['🏡', 'tile-purple'], ['✈️', 'tile-teal']].map(([emoji, tile], index) => (
            <span key={emoji} className={`tile ${tile}${index === 1 ? ' picked' : ''}`}>{emoji}{index === 1 && <Icon name="check" />}</span>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="lt-mini">
      <div className="lt-metric">
        <span className="lt-metric-label">Today’s steps<small>Run a 10 km race</small></span>
        <Icon name="local_fire_department" filled />
        <strong>3/4<small>done</small></strong>
      </div>
      <div className="lt-bars" aria-hidden="true">
        {[40, 65, 50, 80, 70, 95, 75].map((height, index) => <span key={index} style={{ height: `${height}%` }} className={index === 5 ? 'peak' : ''} />)}
      </div>
      <div className="lt-bars-days">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={index}>{day}</span>)}</div>
    </div>
  );
}

export default function Landing() {
  const { mode, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [story, setStory] = useState(0);
  const [person, setPerson] = useState(0);
  const [pulse, setPulse] = useState(0);
  const peopleStage = useRef(null);
  const [peopleVisible, setPeopleVisible] = useState(false);
  const [peopleTick, setPeopleTick] = useState(0);

  // Watch whether the "Built for" stories are on screen.
  useEffect(() => {
    const node = peopleStage.current;
    if (!node || !('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(([entry]) => setPeopleVisible(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Move to the next story every few seconds, with the tap sound, while it's on screen.
  useEffect(() => {
    if (!peopleVisible || document.hidden) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setTimeout(() => {
      playTap();
      setPerson(current => (current + 1) % PEOPLE.length);
      setPulse(count => count + 1);
    }, 4500);
    return () => clearTimeout(timer);
  }, [person, peopleTick, peopleVisible]);
  const tabRefs = useRef([]);

  /* ---------- How it works: auto-swiping carousel ---------- */
  // `pos` is the track position; STORY.length is a copy of the first card placed after the last,
  // so the loop keeps moving left and then snaps back to the real first card without a visible jump.
  const [pos, setPos] = useState(0);
  const [snapping, setSnapping] = useState(false);
  // The copy of the last card (left of card 1) is only shown while it's needed, so card 1 looks
  // exactly like the first time; after looping back it fades out instead of disappearing.
  const [ghostLeft, setGhostLeft] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [drag, setDrag] = useState(0);
  const [reducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false);
  const [pageHidden, setPageHidden] = useState(() => document.hidden);
  const dragRef = useRef(null);
  const paused = hovered || reducedMotion || pageHidden || drag !== 0;

  const goTo = useCallback(index => { setSnapping(false); setStory(index); setPos(index); }, []);
  const next = useCallback(() => {
    setSnapping(false);
    setStory(current => {
      const following = (current + 1) % STORY.length;
      setPos(following === 0 ? STORY.length : following); // last → the copy of the first, still moving left
      return following;
    });
  }, []);
  const previous = useCallback(() => {
    setSnapping(false);
    setStory(current => {
      const before = (current - 1 + STORY.length) % STORY.length;
      setPos(current === 0 ? -1 : before); // first → the copy of the last, still moving right
      return before;
    });
  }, []);

  useEffect(() => {
    if (paused) return undefined;
    const timer = setTimeout(next, STORY_INTERVAL);
    return () => clearTimeout(timer);
  }, [story, paused, next]);

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // After sliding onto the copy of the first card, jump (without animation) to the real one.
  const onTrackTransitionEnd = event => {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
    if (pos === STORY.length) { setGhostLeft(true); setSnapping(true); setPos(0); }
    else if (pos === -1) { setSnapping(true); setPos(STORY.length - 1); }
  };
  useEffect(() => {
    if (!snapping) return undefined;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setSnapping(false)));
    return () => cancelAnimationFrame(frame);
  }, [snapping]);
  // Once back on card 1, fade the left copy away so the card sits exactly as it did at the start.
  useEffect(() => {
    if (!ghostLeft || snapping || pos !== 0) return undefined;
    const timer = setTimeout(() => setGhostLeft(false), 60);
    return () => clearTimeout(timer);
  }, [ghostLeft, snapping, pos]);

  // Swipe / drag: the card follows the finger; a short flick or a third of the width changes card.
  const onPointerDown = event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const card = event.currentTarget.querySelector('.lt-slide');
    dragRef.current = { x: event.clientX, y: event.clientY, width: card ? card.offsetWidth : event.currentTarget.offsetWidth, started: Date.now(), horizontal: null };
  };
  const onPointerMove = event => {
    const start = dragRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (start.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      start.horizontal = Math.abs(dx) > Math.abs(dy);
      if (start.horizontal) event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    if (start.horizontal) setDrag(dx);
  };
  const onPointerUp = () => {
    const start = dragRef.current;
    dragRef.current = null;
    if (!start || !start.horizontal) { setDrag(0); return; }
    // A quarter of a card, or a quick flick, changes card.
    const fast = Date.now() - start.started < 400 && Math.abs(drag) > 40;
    if (drag < -start.width / 4 || (fast && drag < 0)) next();
    else if (drag > start.width / 4 || (fast && drag > 0)) previous();
    setDrag(0);
  };
  // The year people are planning: this year, until October, when next year's boards start.
  const now = new Date();
  const year = now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();

  useEffect(() => {
    const previous = document.title;
    document.title = 'keeptab — Imagine your future, get inspired and act';
    return () => { document.title = previous; };
  }, []);

  // The ☰ menu is for small screens only: close it if the window grows to desktop width.
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const onChange = event => { if (event.matches) setMenuOpen(false); };
    desktop.addEventListener('change', onChange);
    return () => desktop.removeEventListener('change', onChange);
  }, []);

  // Close the phone menu on Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = event => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // Arrow keys move between story tabs (WAI-ARIA tabs pattern).
  const onTabKey = event => {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const target = (story + delta + STORY.length) % STORY.length;
    goTo(target);
    tabRefs.current[target]?.focus();
  };

  const featureCard = feature => (
    <li key={feature.title} className="lt-feature">
      <span className="lt-feature-icon"><Icon name={feature.icon} /></span>
      <h3>{feature.title}</h3>
      <p>{feature.text}</p>
    </li>
  );

  return (
    <div className="landing lt">
      <a className="skip-link" href="#landing-main">Skip to content</a>

      {/* Floating pill navigation */}
      <header className="landing-header">
        <div className="landing-container landing-header-inner">
          <a href="#top" className="landing-brand" aria-label="keeptab home">
            <span className="brand-mark" aria-hidden="true"><Icon name="local_fire_department" filled /></span>
            <span className="title-medium">keeptab</span>
          </a>
          <nav className="landing-nav" aria-label="Main">
            {NAV.map(item => <a key={item.href} href={item.href} className="landing-nav-link">{item.label}</a>)}
          </nav>
          <div className="landing-actions">
            <button type="button" className="round-btn state-layer" onClick={toggleTheme} aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={mode === 'dark' ? 'Light mode' : 'Dark mode'}>
              <Icon name={mode === 'dark' ? 'light_mode' : 'dark_mode'} />
            </button>
            <Link to="/auth" className="btn btn-text state-layer landing-signin">Sign in</Link>
            <Link to="/auth?mode=register" className="btn btn-filled state-layer landing-cta">Get started</Link>
            <button type="button" className="round-btn state-layer landing-menu-btn" onClick={() => setMenuOpen(value => !value)} aria-expanded={menuOpen} aria-controls="landing-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'}>
              <Icon name={menuOpen ? 'close' : 'menu'} />
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav id="landing-menu" className="landing-menu" aria-label="Main">
            {NAV.map(item => <a key={item.href} href={item.href} className="landing-menu-link" onClick={() => setMenuOpen(false)}>{item.label}<Icon name="chevron_right" /></a>)}
            <Link to="/auth" className="btn btn-outlined state-layer btn-block">Sign in</Link>
            <Link to="/auth?mode=register" className="btn btn-filled state-layer btn-block">Get started — it’s free</Link>
          </nav>
        )}
      </header>

      <main id="landing-main" tabIndex={-1}>
        {/* ---------- Hero ---------- */}
        <section className="lt-hero" id="top" aria-labelledby="hero-heading">
          <div className="landing-container lt-hero-grid">
            <div className="lt-hero-copy">
              <p className="lt-badge"><span className="lt-badge-dots" aria-hidden="true"><span /><span /><span /></span>Vision boards · Daily steps · Friends</p>
              <Title as="h1" id="hero-heading" className="lt-display" lead="Make this the year your goals" accent="stick." />
              <p className="lt-lead">Picture the life you want, break it into small daily steps, and bring your friends along to keep you honest. Progress comes easier when someone’s cheering you on.</p>
              <div className="lt-actions">
                <Link to="/auth?mode=register" className="lt-btn lt-btn-ink"><Icon name="auto_awesome_mosaic" />Start your {year} board</Link>
                <a href="#how" className="lt-btn lt-btn-ink lt-btn-ghost"><Icon name="play_circle" />See how it works</a>
              </div>
              <ul className="lt-ticks" role="list">
                <li>Free to start</li>
                <li>No card needed</li>
                <li>Works on any device</li>
              </ul>
            </div>

            <div className="lt-hero-visual" aria-hidden="true">
              <span className="lt-orb" />
              <WebAppMock year={year} />
              <Phone className="lt-hero-phone">
                <PhoneAppBar />
                <div className="lt-card lt-card-lavender lt-card-big">
                  <span className="lt-card-label">Current<br />streak</span>
                  <Icon name="local_fire_department" filled className="lt-card-icon" />
                  <strong className="lt-card-value">9<small>days</small></strong>
                  <span className="lt-status">On track</span>
                  <span className="lt-card-foot">Last check-in · today 07:40</span>
                </div>
                <div className="lt-card">
                  <span className="lt-card-label">Today’s steps</span>
                  <Icon name="checklist" className="lt-card-icon" />
                  <strong className="lt-card-value">3/4</strong>
                  <span className="lt-status">Nearly there</span>
                </div>
                <div className="lt-card">
                  <span className="lt-card-label">{year} board</span>
                  <Icon name="auto_awesome_mosaic" className="lt-card-icon" />
                  <strong className="lt-card-value">12<small>pins</small></strong>
                  <span className="lt-status">Printed</span>
                </div>
                <PhoneDock />
              </Phone>
            </div>
          </div>
        </section>

        {/* ---------- How it works: tabbed story carousel ---------- */}
        <section className="lt-section lt-story" id="how" aria-labelledby="how-heading">
          <div className="landing-container lt-center">
            <Eyebrow>How it works</Eyebrow>
            <Title id="how-heading" lead="From a picture to a" accent="plan" tail=" in minutes." underline />
            <p className="lt-sub">No blank pages and no complicated set-up. Three calm steps, starting today.</p>
            <div className="lt-tabs" role="tablist" aria-label="How it works">
              {STORY.map((item, index) => (
                <button
                  key={item.id}
                  ref={element => { tabRefs.current[index] = element; }}
                  type="button"
                  role="tab"
                  id={`story-tab-${item.id}`}
                  aria-selected={story === index}
                  aria-controls={`story-panel-${item.id}`}
                  tabIndex={story === index ? 0 : -1}
                  className="lt-tab"
                  onClick={() => goTo(index)}
                  onKeyDown={onTabKey}
                >
                  <Icon name={item.icon} />{item.tab}
                  {story === index && !reducedMotion && <span key={`${story}-${paused}`} className={`lt-tab-progress${paused ? ' paused' : ''}`} style={{ animationDuration: `${STORY_INTERVAL}ms` }} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
          <div
            className={`lt-carousel${drag ? ' dragging' : ''}`}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setHovered(false); }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div className={`lt-track${snapping ? ' snapping' : ''}`} style={{ '--index': pos + 1, '--drag': `${drag}px` }} onTransitionEnd={onTrackTransitionEnd}>
              {/* Copies at both ends (last card first, then the first two again) make the loop seamless:
                  the cards peeking in on either side always match what comes next. */}
              {[
                { item: STORY[STORY.length - 1], step: STORY.length - 1, at: -1, copy: 'copy-last' },
                ...STORY.map((item, index) => ({ item, step: index, at: index })),
                { item: STORY[0], step: 0, at: STORY.length, copy: 'copy-first' },
                { item: STORY[1], step: 1, at: STORY.length + 1, copy: 'copy-second' }
              ].map(({ item, step, at, copy }) => (
                <article
                  key={copy || item.id}
                  id={copy ? undefined : `story-panel-${item.id}`}
                  role={copy ? undefined : 'tabpanel'}
                  aria-labelledby={copy ? undefined : `story-tab-${item.id}`}
                  aria-hidden={copy ? true : story !== step}
                  className={`lt-slide lt-tone-${item.tone}${pos === at ? ' active' : ''}${copy === 'copy-last' && pos > -1 && !ghostLeft ? ' lt-slide-ghost' : ''}`}
                >
                  <Zigzag />
                  <div className="lt-slide-copy">
                    <span className="lt-step-num">0{step + 1}</span>
                    <h3>{item.title}</h3>
                    <p>{item.text}</p>
                  </div>
                  <StoryPreview id={item.id} year={year} />
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Features around a phone ---------- */}
        <section className="lt-section lt-features-section" id="features" aria-labelledby="features-heading">
          <div className="landing-container">
            <div className="lt-center">
              <Eyebrow>Features</Eyebrow>
              <Title id="features-heading" lead="Everything you need to" accent="show up" tail=" every day." underline />
            </div>
            <div className="lt-features">
              <ul className="lt-feature-list" role="list">{FEATURES_LEFT.map(featureCard)}</ul>
              <div className="lt-features-phone">
                <Phone className="lt-phone-theme">
                  <CheckinMock />
                </Phone>
              </div>
              <ul className="lt-feature-list" role="list">{FEATURES_RIGHT.map(featureCard)}</ul>
            </div>
          </div>
        </section>

        {/* ---------- Who it's for (illustrative examples, not reviews) ---------- */}
        <section className="lt-section lt-people" aria-labelledby="people-heading">
          <div className="landing-container lt-center">
            <Eyebrow>Built for</Eyebrow>
            <Title id="people-heading" lead="Every kind of" accent="goal." />
            <p className="lt-sub">A few examples of how people use keeptab. Tap a face to read their story.</p>
          </div>
          <div ref={peopleStage} className="landing-container lt-people-stage">
            <div className="lt-people-picks" role="group" aria-label="Choose an example">
              {PEOPLE.map((item, index) => (
                <button key={item.name} type="button" style={{ '--i': index }} className={`lt-person ${item.spot}${person === index ? ' on' : ''}`} onClick={() => { playTap(); if (person !== index) setPerson(index); setPulse(count => count + 1); setPeopleTick(count => count + 1); }} aria-pressed={person === index} aria-label={item.role} title={item.role}>
                  <Avatar name={item.name} />
                  {person === index && <span key={pulse} className="lt-person-ripple" aria-hidden="true" />}
                </button>
              ))}
            </div>
            <figure className="lt-quote" aria-live="polite">
              <div className="lt-quote-art"><span key={person} className="lt-quote-pop"><Avatar name={PEOPLE[person].name} /></span></div>
              <figcaption key={person} className="lt-quote-body lt-quote-enter">
                <span className="lt-caps">{PEOPLE[person].role}</span>
                <p>{PEOPLE[person].text}</p>
              </figcaption>
              <span className="lt-quote-mark" aria-hidden="true">”</span>
            </figure>
          </div>
        </section>

        {/* ---------- Compete ---------- */}
        <section className="lt-section" id="compete" aria-labelledby="compete-heading">
          <div className="landing-container">
            <div className="lt-slide lt-tone-lavender lt-compete">
              <Zigzag />
              <div className="lt-slide-copy">
                <Eyebrow>Friends &amp; challenges</Eyebrow>
                <Title id="compete-heading" lead="A little rivalry" accent="goes a long way." />
                <p>Share goals with friends, send a nudge or a cheer, and climb the weekly leaderboard. Book a friend for a challenge of up to 30 days. Whoever shows up most wins, and the loser buys the coffee.</p>
                <ul className="lt-checks" role="list">
                  <li><Icon name="leaderboard" />Weekly, monthly and all-time XP</li>
                  <li><Icon name="event_available" />Book a challenge up to 30 days ahead</li>
                  <li><Icon name="redeem" />Rewards you agree on together</li>
                </ul>
                <Link to="/leaderboard" className="lt-btn lt-btn-ink">Challenge a friend<Icon name="arrow_forward" /></Link>
              </div>
              <LiveLeaderboard />
            </div>
          </div>
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="lt-section lt-faq-section" aria-labelledby="faq-heading">
          <div className="landing-container lt-faq-grid">
            <div>
              <div className="lt-center">
                <Eyebrow>Questions</Eyebrow>
                <Title id="faq-heading" lead="Good to" accent="know." />
              </div>
              <div className="lt-faq">
                {FAQ.map(item => (
                  <details key={item.q} className="lt-faq-item">
                    <summary>{item.q}<Icon name="add" /></summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
      <InstallFab />
    </div>
  );
}
