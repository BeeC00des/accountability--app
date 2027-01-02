import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API, useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Avatar, ErrorBanner, Icon, Spinner } from '../components/ui';
import CheckInDialog from '../components/CheckInDialog';
import NudgeDialog from '../components/NudgeDialog';
import ReportCard from '../components/ReportCard';
import PushNotifications from '../components/PushNotifications';
import GoalCelebration from '../components/GoalCelebration';
import { FlipNumber } from '../components/StreakDialog';
import { apiError, dayKey, firstName, formatDate, plural, relativeTime } from '../lib/format';
import useToday from '../lib/useToday';
import { MOODS, periodLabel, periodWord, tileClass } from '../lib/goals';
import { savePreference } from '../lib/consent';

const WINS_KEY = 'accountable-celebrated-goals';
const SETUP_DISMISSED = 'accountable-setup-dismissed';
const DAY_MS = 86400000;
const readFlag = key => { try { return window.localStorage.getItem(key) === '1'; } catch { return false; } };
const writeFlag = key => savePreference(key, '1');
const startOfDay = value => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date; };

/** Friendly mascot: a soft "sun" blob with a face. Decorative. */
const Mascot = () => (
  <svg className="mascot" viewBox="0 0 120 120" aria-hidden="true">
    <g className="mascot-body">
      {Array.from({ length: 9 }, (_, index) => {
        const angle = (index / 9) * Math.PI * 2;
        return <circle key={index} cx={60 + Math.cos(angle) * 30} cy={60 + Math.sin(angle) * 30} r="20" />;
      })}
      <circle cx="60" cy="60" r="36" />
    </g>
    <g className="mascot-face">
      <circle cx="49" cy="55" r="4" />
      <circle cx="71" cy="55" r="4" />
      <path d="M52 66 q8 7 16 0" fill="none" strokeWidth="3.5" strokeLinecap="round" />
    </g>
  </svg>
);

/** Month calendar with a check badge on every day that has at least one completed check-in. */
/** One header for every Today section: icon badge, title, a short status line and a "See all" button. */
function SectionHeader({ id, icon, title, meta, to, level = 'h2' }) {
  const Heading = level;
  return (
    <div className="dash-head">
      <span className="dash-head-badge" aria-hidden="true"><Icon name={icon} /></span>
      <span className="dash-head-text">
        <Heading id={id} className="dash-head-title">{title}</Heading>
        {meta && <span className="dash-head-meta">{meta}</span>}
      </span>
      {to && <Link to={to} className="dash-head-link state-layer">See all<Icon name="chevron_right" size="18" /></Link>}
    </div>
  );
}

function MonthCalendar({ completedDays, monthStart }) {
  const today = startOfDay(new Date());
  const year = monthStart.getFullYear();
  const month = monthStart.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = (monthStart.getDay() + 6) % 7; // Monday-first week
  const weekdays = Array.from({ length: 7 }, (_, index) => formatDate(new Date(2024, 0, 1 + index), { weekday: 'narrow' }));

  return (
    <div className="calendar" role="grid" aria-label={formatDate(monthStart, { month: 'long', year: 'numeric' })}>
      <div className="calendar-row calendar-weekdays" role="row">
        {weekdays.map((day, index) => <span key={index} role="columnheader" className="label-small text-variant">{day}</span>)}
      </div>
      <div className="calendar-grid" role="rowgroup">
        {Array.from({ length: leading }, (_, index) => <span key={`pad-${index}`} className="calendar-cell pad" aria-hidden="true" />)}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const date = new Date(year, month, index + 1);
          const key = dayKey(date);
          const done = completedDays.has(key);
          const isToday = date.getTime() === today.getTime();
          const future = date > today;
          return (
            <span
              key={key}
              role="gridcell"
              className={`calendar-cell${done ? ' done' : ''}${isToday ? ' today' : ''}${future ? ' future' : ''}`}
              aria-label={`${formatDate(date, { month: 'long', day: 'numeric' })}${done ? ', checked in' : ''}${isToday ? ', today' : ''}`}
              aria-current={isToday ? 'date' : undefined}
            >
              {index + 1}
              {done && <span className="calendar-check" aria-hidden="true"><Icon name="check" /></span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function Today() {
  const { user, updateUser } = useAuth();
  const { notify, streakOpen, setStreakOpen, setUnread } = useApp();
  const today = useToday(); // follows the real date: a new day reloads the overview
  const [yearCounter, setYearCounter] = useState(null);
  const [completedGoals, setCompletedGoals] = useState([]);
  const [dismissedWins, setDismissedWins] = useState(() => { try { return JSON.parse(window.localStorage.getItem(WINS_KEY) || '[]'); } catch { return []; } });
  const navigate = useNavigate();
  const [goals, setGoals] = useState([]);
  const [friends, setFriends] = useState([]);
  const [inbox, setInbox] = useState([]);
  const [inboxCount, setInboxCount] = useState(0);
  // Delete a reminder straight from the Today card (it disappears at once; it comes back if the server says no).
  const deleteReminder = async reminder => {
    const before = inbox;
    setInbox(current => current.filter(item => item._id !== reminder._id));
    setInboxCount(count => Math.max(0, count - 1));
    try {
      await API.delete(`/reminders/${reminder._id}`);
      if (!reminder.isRead) setUnread?.(count => Math.max(0, count - 1));
      notify('Reminder deleted');
    } catch (deleteError) {
      setInbox(before);
      setInboxCount(count => count + 1);
      notify(apiError(deleteError, 'Could not delete this reminder.'));
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickId, setQuickId] = useState('');
  const [checkInGoal, setCheckInGoal] = useState(null);
  const [nudgeFriend, setNudgeFriend] = useState(null);
  const [setupDismissed, setSetupDismissed] = useState(() => readFlag(SETUP_DISMISSED));

  const load = useCallback(async () => {
    setError('');
    try {
      const [goalsResponse, friendsResponse, inboxResponse, doneResponse] = await Promise.all([
        API.get('/goals', { params: { status: 'active' } }),
        API.get('/friends'),
        API.get('/reminders', { params: { filter: 'unread' } }),
        API.get('/goals', { params: { status: 'completed' } }).catch(() => ({ data: { goals: [] } }))
      ]);
      setCompletedGoals(doneResponse.data.goals || []);
      setGoals(goalsResponse.data.goals || []);
      setFriends(friendsResponse.data.friends || []);
      setInbox((inboxResponse.data.reminders || []).slice(0, 3));
      setInboxCount((inboxResponse.data.reminders || []).length);
    } catch (loadError) {
      setError(apiError(loadError, 'Could not load today’s overview.'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load, today]);
  // Goals achieved in the last week that haven't been dismissed yet.
  const wins = useMemo(() => {
    const seen = new Set();
    return [...goals, ...completedGoals].filter(goal => {
      if (!goal.achievedAt || seen.has(goal._id) || dismissedWins.includes(goal._id)) return false;
      seen.add(goal._id);
      return Date.now() - new Date(goal.achievedAt).getTime() < 7 * 86400000;
    }).sort((a, b) => new Date(b.achievedAt) - new Date(a.achievedAt));
  }, [goals, completedGoals, dismissedWins]);
  const dismissWin = id => setDismissedWins(current => {
    const next = [...current, id].slice(-50);
    try { window.localStorage.setItem(WINS_KEY, JSON.stringify(next)); } catch { /* shows again next visit */ }
    return next;
  });
  // Year counter (X/365) — refreshed when the streak dialog closes, in case the year was flipped.
  useEffect(() => {
    if (streakOpen) return;
    API.get('/streaks').then(response => setYearCounter(response.data)).catch(() => {});
  }, [streakOpen, goals, today]);

  const replaceGoal = updated => setGoals(current => current.map(goal => (goal._id === updated._id ? updated : goal)));

  const quickCheckIn = async goal => {
    setQuickId(goal._id);
    try {
      const response = await API.post(`/goals/${goal._id}/checkin`, { completed: true });
      replaceGoal(response.data.goal);
      if (response.data.user) updateUser(response.data.user);
      notify(`${goal.emoji} Done ${periodLabel(goal)}`, { actionLabel: 'Add note', onAction: () => setCheckInGoal(response.data.goal) });
    } catch (checkInError) {
      notify(apiError(checkInError, 'Could not check in.'));
    } finally {
      setQuickId('');
    }
  };

  const pending = useMemo(() => goals.filter(goal => !goal.checkedInThisPeriod), [goals]);
  const plan = useMemo(() => [...pending, ...goals.filter(goal => goal.checkedInThisPeriod)], [goals, pending]);
  const needNudge = friends.filter(friend => !friend.checkedInToday).slice(0, 4);

  // Month view: which days had a completed check-in, and how many check-ins were due vs. done.
  const month = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const today = startOfDay(now);
    const completedDays = new Set();
    let expected = 0;
    let achieved = 0;
    goals.forEach(goal => {
      const completedThisMonth = (goal.checkIns || []).filter(checkIn => checkIn.completed && new Date(checkIn.date) >= monthStart);
      completedThisMonth.forEach(checkIn => completedDays.add(dayKey(checkIn.date)));
      const from = new Date(Math.max(monthStart.getTime(), startOfDay(goal.startDate || goal.createdAt).getTime()));
      const days = from <= today ? Math.floor((today - from) / DAY_MS) + 1 : 0;
      const due = goal.frequency === 'weekly' ? Math.ceil(days / 7) : days;
      expected += due;
      achieved += Math.min(due, completedThisMonth.length);
    });
    return { monthStart, completedDays, expected, achieved, rate: expected ? Math.round((achieved / expected) * 100) : 0 };
  }, [goals, today]);

  const setupSteps = [
    { done: goals.length > 0, label: 'Create your first goal', detail: 'Something small you can check in on.', to: '/goals?new=1', icon: 'flag' },
    { done: friends.length > 0, label: 'Add an accountability partner', detail: 'Friends can nudge and cheer you on.', to: '/friends?tab=add', icon: 'person_add' },
    { done: readFlag('accountable-reminder-set'), label: 'Choose your reminder times', detail: `Currently ${user?.reminderTime || '08:00'} and ${user?.reminderTime2 || '20:00'} · ${user?.timezone || 'UTC'}`, to: '/profile#settings', icon: 'schedule' }
  ];
  const setupRemaining = setupSteps.filter(step => !step.done).length;
  const showSetup = !setupDismissed && setupRemaining > 0;

  if (loading) return <Spinner label="Loading today" />;

  const name = firstName(user?.name);
  const hero = !goals.length
    ? { lead: 'what goal', tail: 'will you start?', copy: 'Pick one thing that matters. We’ll help you show up for it.', cta: 'Create your first goal' }
    : pending.length
      ? { lead: 'one small step', tail: 'at a time.', copy: `${plural(pending.length, 'goal')} waiting for a check-in. You’ve got this.`, cta: `Check in · ${pending[0].title}` }
      : { lead: 'you showed up', tail: 'today.', copy: 'Every goal is checked in. Enjoy the momentum.', cta: 'Review your goals' };
  const heroAction = () => {
    if (!goals.length) navigate('/goals?new=1');
    else if (pending.length) setCheckInGoal(pending[0]);
    else navigate('/goals');
  };

  return (
    <div className="page today-page">
      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="today-grid">
        <div className="today-main">
          {wins.slice(0, 2).map(goal => <GoalCelebration key={goal._id} goal={goal} name={name} onDismiss={() => dismissWin(goal._id)} />)}
          <section className="hero" aria-labelledby="hero-title">
            <p className="hero-date label-medium">{formatDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            <Mascot />
            <h1 id="hero-title" className="hero-title">
              {name}, <span className="italic-accent">{hero.lead}</span> {hero.tail}
            </h1>
            <p className="hero-copy body-medium">{hero.copy}</p>
            <button type="button" className="slide-cta state-layer" onClick={heroAction}>
              <Icon name="keyboard_double_arrow_right" className="slide-cta-hint" />
              <span className="slide-cta-label">{hero.cta}</span>
              <span className="slide-cta-knob"><Icon name="keyboard_double_arrow_right" /></span>
            </button>
          </section>

          {showSetup && (
            <section className="card setup-card" aria-labelledby="setup-title">
              <div className="card-header">
                <div>
                  <h2 id="setup-title" className="title-medium">Get set up</h2>
                  <p className="body-small text-variant">{3 - setupRemaining} of 3 done</p>
                </div>
                <button type="button" className="icon-btn state-layer" onClick={() => { writeFlag(SETUP_DISMISSED); setSetupDismissed(true); }} aria-label="Dismiss setup"><Icon name="close" /></button>
              </div>
              <ol className="list setup-list" role="list">
                {setupSteps.map(step => (
                  <li key={step.label}>
                    <Link to={step.to} className={`list-item state-layer setup-step${step.done ? ' done' : ''}`}>
                      <span className={`check-btn${step.done ? ' done' : ''}`} aria-hidden="true"><Icon name={step.done ? 'check' : step.icon} /></span>
                      <span className="list-item-content">
                        <span className="list-item-headline">{step.label}</span>
                        <span className="list-item-supporting">{step.done ? 'Done' : step.detail}</span>
                      </span>
                      {!step.done && <Icon name="chevron_right" className="text-variant" />}
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

        </div>

        <aside className="today-side">
          <section className="month-card" aria-labelledby="month-title">
            <h2 id="month-title" className="visually-hidden">{formatDate(month.monthStart, { month: 'long' })} progress</h2>
            <p className="month-figure"><strong>{month.achieved}/{month.expected}</strong><span className="body-small">check-ins achieved</span></p>
            <span className="completion-pill"><span className="italic-accent">{month.rate}%</span> completion</span>
            <p className={`label-medium month-streak${user?.streakToday ? ' lit' : ''}`}>
              {user?.streakToday
                ? `🔥 ${plural(user?.streak || 0, 'day')} streak — extended today`
                : (user?.streak || 0) > 0
                  ? `🔥 ${plural(user.streak, 'day')} streak — finish one step or check-in to keep it`
                  : '🔥 Finish one step or check-in to start a streak'}
            </p>
            {yearCounter && (
              <button type="button" className={`year-chip state-layer${yearCounter.needsFlip ? ' needs-flip' : ''}`} onClick={() => setStreakOpen(true)} aria-label={yearCounter.needsFlip ? `New year: flip your counter to ${yearCounter.current.year}` : `${yearCounter.counter.activeDays} of ${yearCounter.counter.daysInYear} days in ${yearCounter.counter.year}. Open your streak.`}>
                <FlipNumber value={yearCounter.counter.activeDays} className="flip-sm" />
                <span className="year-chip-of">/{yearCounter.counter.daysInYear}</span>
                <span className="year-chip-label">{yearCounter.needsFlip ? `🎆 Flip to ${yearCounter.current.year}` : `days in ${yearCounter.counter.year}`}</span>
                <Icon name="chevron_right" />
              </button>
            )}
          </section>

          <section className="card calendar-card" aria-labelledby="calendar-title">
            <div className="card-header">
              <h2 id="calendar-title" className="title-medium">{formatDate(month.monthStart, { month: 'long', year: 'numeric' })}</h2>
              <span className="body-small text-variant">{plural(month.completedDays.size, 'active day')}</span>
            </div>
            <MonthCalendar completedDays={month.completedDays} monthStart={month.monthStart} />
          </section>

        </aside>
      </div>

      <PushNotifications compact />

      {/* Full width: plan, circle and reminders side by side */}
      <div className={`today-row${goals.length ? '' : ' no-plan'}`}>
      {goals.length > 0 && (
        <section className="card dash-section today-plan" aria-labelledby="plan-title">
          <SectionHeader
            id="plan-title"
            icon="task_alt"
            title="Your plan for today"
            meta={pending.length ? `${goals.length - pending.length} of ${plural(goals.length, 'goal')} done · ${pending.length} to go` : `All ${plural(goals.length, 'goal')} done today 🎉`}
            to="/goals"
          />
          <div className="dash-progress" role="progressbar" aria-label="Today's plan" aria-valuemin={0} aria-valuemax={goals.length} aria-valuenow={goals.length - pending.length}>
            <span style={{ width: `${goals.length ? ((goals.length - pending.length) / goals.length) * 100 : 0}%` }} />
          </div>
          <ul className="plan-list" role="list">
            {plan.map(goal => {
              const done = goal.checkedInThisPeriod;
              const mood = MOODS.find(item => item.value === goal.currentCheckIn?.mood);
              return (
                <li key={goal._id} className={`plan-item${done ? ' done' : ''}`}>
                  <span className={`tile ${tileClass(goal)}`} aria-hidden="true">{goal.emoji || '🎯'}</span>
                  <button type="button" className="plan-item-body" onClick={() => setCheckInGoal(goal)}>
                    <span className="list-item-headline">{goal.title}</span>
                    <span className="list-item-supporting">
                      {done
                        ? `Done ${periodLabel(goal)}${mood ? ` · ${mood.emoji} ${mood.label}` : ''}`
                        : goal.streak > 0 ? `🔥 ${plural(goal.streak, periodWord(goal))} streak · tap to check in` : 'Tap to complete this goal'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`check-btn state-layer${done ? ' done' : ''}`}
                    onClick={() => (done ? setCheckInGoal(goal) : quickCheckIn(goal))}
                    disabled={quickId === goal._id}
                    aria-label={done ? `${goal.title} done — edit check-in` : `Mark ${goal.title} done ${periodLabel(goal)}`}
                  >
                    <Icon name="check" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="today-pair">
        <section className="card section-card dash-section" aria-labelledby="circle-title">
          <SectionHeader
            id="circle-title"
            icon="group"
            title="Your circle"
            meta={!friends.length ? 'No friends yet' : needNudge.length ? `${plural(needNudge.length, 'friend')} to nudge` : `${plural(friends.length, 'friend')} · all checked in`}
            to="/friends"
          />
          {friends.length === 0 ? (
            <div className="section-empty-block">
              <p className="body-medium text-variant">Accountability works better together.</p>
              <Link to="/friends?tab=add" className="btn btn-tonal state-layer"><Icon name="person_add" />Add a friend</Link>
            </div>
          ) : needNudge.length === 0 ? (
            <p className="body-medium text-variant section-empty"><Icon name="verified" filled className="text-primary" />Everyone has checked in today.</p>
          ) : (
            <ul className="list" role="list">
              {needNudge.map(friend => (
                <li key={friend._id} className="list-item">
                  <Avatar name={friend.name} src={friend.avatar} />
                  <span className="list-item-content">
                    <span className="list-item-headline">{friend.name}</span>
                    <span className="list-item-supporting">Last check-in {relativeTime(friend.lastCheckIn).toLowerCase()}</span>
                  </span>
                  <button type="button" className="btn btn-tonal btn-sm state-layer" onClick={() => setNudgeFriend(friend)} disabled={friend.nudgesSentToday >= 3} title={friend.nudgesSentToday >= 3 ? 'Daily limit reached' : undefined}>Nudge</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card section-card dash-section" aria-labelledby="inbox-title">
          <SectionHeader
            id="inbox-title"
            icon="notifications"
            title="Daily reminders"
            meta={inboxCount ? `${inboxCount} unread` : 'All caught up'}
            to="/inbox"
          />
          {inbox.length === 0 ? (
            <p className="body-medium text-variant section-empty"><Icon name="mark_email_read" className="text-primary" />You’re all caught up.</p>
          ) : (
            <ul className="list" role="list">
              {inbox.map(reminder => {
                const automated = reminder.type === 'automated';
                return (
                  <li key={reminder._id} className="dash-reminder">
                    <button type="button" className="list-item three-line state-layer" onClick={() => navigate('/inbox')}>
                      <Avatar name={reminder.from?.name} icon={automated ? 'alarm' : reminder.type === 'encouragement' ? 'celebration' : undefined} size="sm" />
                      <span className="list-item-content">
                        <span className="list-item-overline">{automated ? 'Daily reminder' : reminder.from?.name || 'A friend'} · {relativeTime(reminder.createdAt)}</span>
                        <span className="list-item-supporting clamp-2">{reminder.message}</span>
                      </span>
                    </button>
                    <button type="button" className="icon-btn state-layer dash-reminder-delete" onClick={() => deleteReminder(reminder)} aria-label="Delete this reminder" title="Delete">
                      <Icon name="delete" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      </div>

      <ReportCard snapshot={{
        name: user?.name || 'You',
        streak: user?.streak || 0,
        streakToday: Boolean(user?.streakToday),
        planDone: goals.length - pending.length,
        planTotal: goals.length,
        monthRate: month.rate,
        monthAchieved: month.achieved,
        monthExpected: month.expected
      }} />

      {checkInGoal && <CheckInDialog goal={checkInGoal} onClose={() => setCheckInGoal(null)} onSaved={goal => { replaceGoal(goal); setCheckInGoal(null); }} />}
      {nudgeFriend && <NudgeDialog friend={nudgeFriend} onClose={() => setNudgeFriend(null)} onSent={() => setFriends(current => current.map(friend => (friend._id === nudgeFriend._id ? { ...friend, nudgesSentToday: friend.nudgesSentToday + 1 } : friend)))} />}
    </div>
  );
}
