import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API, useAuth } from '../context/AuthContext';
import PublicShell from '../components/PublicShell';
import { Avatar, ErrorBanner, Icon, Spinner } from '../components/ui';
import { apiError, plural } from '../lib/format';

/* Public live leaderboard: week / month / all-time points that update the moment anyone checks in,
   the monthly race (top 2 win), past monthly winners and streak rewards. Tiers mirror server/utils/rewards.js. */
const TIERS = [
  { days: 30, icon: 'local_cafe', items: ['Airtime', 'keeptab cup'], value: '₦5,000' },
  { days: 90, icon: 'devices', items: ['Airtime', 'Data', 'Productivity kit'], value: '₦10,000' },
  { days: 180, icon: 'shopping_basket', items: ['keeptab cup', 'Raw food pack'], value: null },
  { days: 360, icon: 'workspace_premium', items: ['Food treat with the founder', 'Swag pack', 'Become an ambassador'], value: null, top: true }
];
const RANGES = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'Month' },
  { value: 'all', label: 'All time' }
];
const MEDALS = ['🥇', '🥈', '🥉'];
const ROW = 64; // px per row, used to slide rows into their new place
const SHOW = 15;

/** Counts from the old value to the new one, like a price ticker. */
function TickNumber({ value }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); from.current = value; return undefined; }
    const began = performance.now();
    let frame;
    const step = now => {
      const t = Math.min(1, (now - began) / 800);
      setShown(Math.round(start + (value - start) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(step); else from.current = value;
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); from.current = value; };
  }, [value]);
  return <>{shown.toLocaleString()}</>;
}

/** Live connection: server-sent events, with a slow poll as a safety net. */
function useLiveBoard(load) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hidden) load(true); }, 350); };
    const base = (API.defaults.baseURL || '/api').replace(/\/+$/, '');
    let source;
    if ('EventSource' in window) {
      source = new EventSource(`${base}/leaderboard/stream`);
      source.onopen = () => setLive(true);
      source.onerror = () => setLive(false);
      source.addEventListener('activity', refresh);
    }
    const poll = setInterval(() => { if (!document.hidden) load(true); }, 45000);
    const onVisible = () => { if (!document.hidden) load(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { source?.close(); clearInterval(poll); clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [load]);
  return live;
}

function LiveBoard({ rows, range, onRange, live, gains, total }) {
  const [all, setAll] = useState(false);
  const ranked = useMemo(() => {
    const sorted = [...rows].sort((a, b) => b.points[range] - a.points[range] || b.streak - a.streak || a.name.localeCompare(b.name));
    let rank = 0;
    return sorted.map((row, index) => {
      if (!index || sorted[index - 1].points[range] !== row.points[range]) rank = index + 1;
      return { ...row, rank, place: index };
    });
  }, [rows, range]);
  const visible = all ? ranked : ranked.slice(0, SHOW);
  const me = ranked.find(row => row.isMe);
  const meHidden = me && !visible.includes(me);
  // Rows are laid out by id in a stable order and moved with transform, so a change in rank slides smoothly.
  const byId = useMemo(() => [...visible].sort((a, b) => String(a._id).localeCompare(String(b._id))), [visible]);

  return (
    <section className="lb-board" aria-labelledby="lb-board-title">
      <div className="lb-board-top">
        <h2 id="lb-board-title" className="visually-hidden">Leaderboard</h2>
        <div className="lb-tabs" role="tablist" aria-label="Points period">
          {RANGES.map(item => (
            <button key={item.value} type="button" role="tab" aria-selected={range === item.value} className={`lb-tab${range === item.value ? ' on' : ''}`} onClick={() => onRange(item.value)}>{item.label}</button>
          ))}
        </div>
      </div>
      <ol className="lb-rows" role="list" style={{ height: visible.length * ROW }} aria-live="polite">
        {byId.map(row => {
          const gain = gains[row._id] || 0;
          return (
            <li key={row._id} className={`lb-row${row.isMe ? ' me' : ''}${gain > 0 ? ' up' : ''}`} style={{ transform: `translateY(${row.place * ROW}px)` }}>
              <span className="lb-rank">{row.rank <= 3 && row.points[range] > 0 ? <span aria-label={`Rank ${row.rank}`}>{MEDALS[row.rank - 1]}</span> : row.rank}</span>
              <Avatar name={row.name} src={row.avatar} size="sm" />
              <span className="lb-name">{row.isMe ? 'You' : row.name}</span>
              <span className="lb-streak" title={`${row.streak}-day streak`}><span aria-hidden="true">🔥</span>{row.streak}</span>
              <strong className="lb-xp">
                {gain > 0 && <span key={`${row._id}-${row.points[range]}`} className="lb-gain" aria-hidden="true"><span className="rw-coin" />+{gain}</span>}
                <TickNumber value={row.points[range]} /> XP
              </strong>
            </li>
          );
        })}
      </ol>
      {meHidden && (
        <div className="lb-row lb-row-static me">
          <span className="lb-rank">{me.rank}</span><Avatar name={me.name} src={me.avatar} size="sm" /><span className="lb-name">You</span>
          <span className="lb-streak"><span aria-hidden="true">🔥</span>{me.streak}</span><strong className="lb-xp">{me.points[range].toLocaleString()} XP</strong>
        </div>
      )}
      <div className="lb-board-foot">
        <span className={`lb-live${live ? ' on' : ''}`}><span className="lb-live-dot" aria-hidden="true" />{live ? 'Live · updates the moment someone checks in' : 'Connecting…'}</span>
        {ranked.length > SHOW && <button type="button" className="btn btn-text btn-sm state-layer" onClick={() => setAll(value => !value)}>{all ? 'Show top 15' : `Show all ${total}`}</button>}
      </div>
    </section>
  );
}

function RaceCard({ race, signedIn }) {
  if (!race) return null;
  return (
    <section className="lb-card lb-race" aria-labelledby="lb-race-title">
      <span className="lb-pill"><Icon name="emoji_events" size="16" />{race.label}</span>
      <h2 id="lb-race-title" className="lb-card-title">Top 2 this month win</h2>
      <ol className="lb-prizes" role="list">
        {[0, 1].map(index => {
          const row = race.top[index];
          return (
            <li key={index} className={`lb-prize${row?.isMe ? ' me' : ''}`}>
              <span className="lb-prize-medal" aria-hidden="true">{MEDALS[index]}</span>
              <span className="lb-prize-who">
                <strong>{row ? (row.isMe ? 'You' : row.name) : 'Open spot'}</strong>
                <span>{row ? `${row.points.toLocaleString()} XP this month` : 'Could be you'}</span>
              </span>
              <span className="lb-prize-gift"><Icon name="redeem" size="16" />{race.prizes[index]?.prize}</span>
            </li>
          );
        })}
      </ol>
      {signedIn && race.me && <p className="lb-race-me">You: <b>{race.me.points.toLocaleString()} XP</b> · #{race.me.place} this month</p>}
      <p className="lb-card-note">Check-ins earn 10 XP, finished steps 5 XP. The race starts again on the 1st of each month.</p>
    </section>
  );
}

function StreakCard({ me }) {
  const streak = me?.streak || 0;
  const next = TIERS.find(tier => streak < tier.days);
  const from = [...TIERS].reverse().find(tier => streak >= tier.days)?.days || 0;
  const percent = next ? Math.round(((streak - from) / (next.days - from)) * 100) : 100;
  return (
    <section className="lb-card lb-mine" aria-labelledby="lb-mine-title">
      <div className="lb-mine-top">
        <span className="lb-flame" aria-hidden="true">🔥</span>
        <span><strong>{streak}</strong> day streak</span>
      </div>
      <h2 id="lb-mine-title" className="lb-card-title">{next ? `${plural(next.days - streak, 'day')} to your ${next.days}-day reward` : 'Every reward unlocked 🎉'}</h2>
      <div className="lb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Progress to next reward"><span style={{ width: `${Math.max(percent, 4)}%` }} /></div>
      {next && <p className="lb-card-note">Win {next.items.join(', ').toLowerCase()}{next.value ? ` (${next.value})` : ''}.</p>}
    </section>
  );
}

function JoinCard() {
  return (
    <section className="lb-card lb-join">
      <h2 className="lb-card-title">Get on the board</h2>
      <p className="lb-card-note">Sign up free, check in every day, and win airtime, data, cups and more.</p>
      <Link to="/auth?mode=register" className="btn btn-filled btn-block state-layer"><Icon name="local_fire_department" />Start your streak</Link>
    </section>
  );
}

function Winners({ winners }) {
  if (!winners?.length) return null;
  return (
    <section className="lb-card" aria-labelledby="lb-winners-title">
      <h2 id="lb-winners-title" className="lb-card-title">Past monthly winners</h2>
      <ul className="lb-winners" role="list">
        {winners.map(entry => (
          <li key={entry.month}>
            <span className="lb-winners-month">{entry.label}</span>
            {entry.winners.map(winner => (
              <span key={winner.place} className="lb-winner"><span aria-hidden="true">{MEDALS[winner.place - 1]}</span><Avatar name={winner.name} src={winner.avatar} size="sm" /><strong>{winner.name}</strong><span>{winner.points.toLocaleString()} XP</span></span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Leaderboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState('week');
  const [gains, setGains] = useState({});
  const previous = useRef(null);
  const clearGains = useRef(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setError('');
    try {
      const response = await API.get('/leaderboard/global');
      const next = response.data;
      // Work out who just gained points, for the coin pop and green flash.
      if (previous.current) {
        const before = new Map(previous.current.leaderboard.map(row => [row._id, row.points]));
        const found = {};
        next.leaderboard.forEach(row => {
          const old = before.get(row._id);
          if (old && row.points.all > old.all) found[row._id] = row.points.all - old.all;
        });
        if (Object.keys(found).length) {
          setGains(found);
          clearTimeout(clearGains.current);
          clearGains.current = setTimeout(() => setGains({}), 2400);
        }
      }
      previous.current = next;
      setData(next);
    } catch (loadError) {
      if (!quiet) setError(apiError(loadError, 'Could not load the leaderboard.'));
    }
  }, []);
  useEffect(() => { load(); return () => clearTimeout(clearGains.current); }, [load]);
  const live = useLiveBoard(load);
  const streak = data?.me?.streak || 0;

  return (
    <PublicShell title="Leaderboard" wide>
      <div className="lb-page">
        <header className="lb-hero">
          <p className="lb-eyebrow"><span className="lb-live-dot" aria-hidden="true" />Live leaderboard</p>
          <h1 className="lb-title">Show up. Climb. <span className="italic-accent">Win.</span></h1>
          <p className="body-large text-variant">Every check-in moves you up. The top 2 each month win prizes, and long streaks unlock rewards.</p>
        </header>

        {error && <ErrorBanner message={error} onRetry={() => load()} />}

        {!data && !error ? <div className="lb-loading"><Spinner /></div> : data && (
          <div className="lb-layout">
            <LiveBoard rows={data.leaderboard} range={range} onRange={setRange} live={live} gains={gains} total={data.total} />
            <aside className="lb-side">
              <RaceCard race={data.race} signedIn={Boolean(user)} />
              {user ? <StreakCard me={data.me} /> : <JoinCard />}
              <Winners winners={data.winners} />
            </aside>
          </div>
        )}

        <section className="lb-rewards" aria-labelledby="lb-rewards-title">
          <h2 id="lb-rewards-title" className="lb-section-title">Streak rewards</h2>
          <p className="body-medium text-variant">Days in a row with a check-in or a finished step. Miss a day and the streak starts again.</p>
          <ol className="lb-tiers" role="list">
            {TIERS.map(tier => {
              const won = streak >= tier.days;
              return (
                <li key={tier.days} className={`lb-tier${tier.top ? ' top' : ''}${won ? ' won' : ''}`}>
                  <span className="lb-tier-icon" aria-hidden="true"><Icon name={tier.icon} /></span>
                  <span className="lb-tier-days"><strong>{tier.days}</strong> day streak</span>
                  <ul className="lb-tier-items" role="list">{tier.items.map(item => <li key={item}><Icon name="check" size="16" />{item}</li>)}</ul>
                  <span className="lb-tier-foot">
                    {tier.value && <span className="lb-tier-value">Worth {tier.value}</span>}
                    {user && <span className="lb-tier-status">{won ? <><Icon name="verified" size="16" />Unlocked</> : `${plural(tier.days - streak, 'day')} to go`}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </PublicShell>
  );
}
