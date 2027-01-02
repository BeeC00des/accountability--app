import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API, useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { accentHex, useTheme } from '../context/ThemeContext';
import { apiError, plural } from '../lib/format';
import { Icon, Spinner } from './ui';
import useToday from '../lib/useToday';

export const REPORT_RANGES = [
  { value: 'week', label: 'Week', previous: 'previous week' },
  { value: 'biweekly', label: '2 weeks', previous: 'previous 2 weeks' },
  { value: 'month', label: 'Month', previous: 'previous 30 days' },
  { value: 'quarter', label: 'Quarter', previous: 'previous quarter' },
  { value: 'half', label: 'Half year', previous: 'previous 6 months' },
  { value: 'year', label: 'Year', previous: 'previous year' }
];
const MOODS = { great: '😄', good: '🙂', okay: '😐', tough: '😣' };
const RANGE_KEY = 'accountable-report-range';
const VIEW_KEY = 'keeptab-report-view'; // 'recent' or a year, e.g. '2026'
const readRange = () => { try { return window.localStorage.getItem(RANGE_KEY) || 'week'; } catch { return 'week'; } };
const shortDate = (key, withYear) => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
/** "20 Dec 2026 – 2 Jan 2027" when the period crosses a new year, otherwise "27 Dec – 2 Jan 2027". */
const rangeText = report => `${shortDate(report.start, report.start.slice(0, 4) !== report.end.slice(0, 4))} – ${shortDate(report.end, true)}`;
/** Days in the period, both ends included. */
const rangeDays = report => Math.round((new Date(`${report.end}T00:00:00Z`) - new Date(`${report.start}T00:00:00Z`)) / 86400000) + 1;
/** Round a chart maximum up to a tidy number so the axis reads 0 · half · max. */
const niceMax = value => {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  const nice = [1, 2, 2.5, 5, 10].find(factor => factor * step >= value) * step;
  return nice % 2 ? nice + 1 : nice;
};

/** Small "↗ 20%" chip: green up, red down, grey when unchanged. */
function DeltaChip({ now, before, unit = '' }) {
  const diff = now - before;
  if (diff === 0) return <span className="rd-chip flat"><Icon name="trending_flat" size="14" />0{unit}</span>;
  const up = diff > 0;
  return (
    <span className={`rd-chip ${up ? 'up' : 'down'}`}>
      <Icon name={up ? 'north_east' : 'south_east'} size="14" />{Math.abs(diff)}{unit}
      <span className="visually-hidden">{up ? 'more' : 'fewer'} than before</span>
    </span>
  );
}

/** Header strip: "Wrap up" title, live date and time, period picker and PDF export. */
function ReportHeader({ report, range, onRange, onExport, exporting, disabled, year }) {
  const [now, setNow] = useState(() => new Date());
  const today = useToday();
  useEffect(() => {
    setNow(new Date()); // a new day shows at once, not on the next tick
    const timer = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(timer);
  }, [today]);
  return (
    <header className="rd-header">
      <div className="rd-hello">
        <h2 id="report-title" className="rd-title">Wrap up</h2>
        <p className="rd-now">
          <span className="rd-now-pill"><Icon name="calendar_today" size="16" /><time dateTime={now.toISOString().slice(0, 10)}>{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</time></span>
          <span className="rd-now-pill"><Icon name="schedule" size="16" /><time dateTime={now.toISOString()}>{now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time></span>
        </p>
      </div>
      <div className="rd-actions">
        {year ? (
          <span className="rd-range rd-range-static">
            <Icon name="calendar_today" size="18" />
            <span className="rd-range-text">{report ? rangeText(report) : 'Loading…'}</span>
            <span className="rd-range-period">{report?.label || year}{report ? ` · ${rangeDays(report)} days` : ''}</span>
          </span>
        ) : (
        <label className="rd-range">
          <span className="visually-hidden">Report period</span>
          <Icon name="calendar_today" size="18" />
          <span className="rd-range-text" title={report ? `${rangeDays(report)} days, today included` : undefined}>{report ? rangeText(report) : 'Loading…'}</span>
          <span className="rd-range-period">{REPORT_RANGES.find(item => item.value === range)?.label}{report && ['week', 'biweekly', 'month'].includes(range) ? ` · ${rangeDays(report)} days` : ''}</span>
          <Icon name="expand_more" size="18" />
          <select value={range} onChange={event => onRange(event.target.value)}>
            {REPORT_RANGES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        )}
        <button type="button" className="btn btn-filled state-layer rd-export" onClick={onExport} disabled={disabled || exporting}>
          <Icon name="download" />{exporting ? 'Creating…' : 'Download PDF'}
        </button>
      </div>
    </header>
  );
}

/** Card 1: the two headline counts, each on its own tinted row (like "Fulltime / Freelance"). */
function ActivityCard({ t, p }) {
  return (
    <article className="rd-card">
      <h3 className="rd-card-title">Activity</h3>
      <div className="rd-rows">
        <div className="rd-row tint-1">
          <strong className="rd-row-value">{t.activeDays}<span>/{t.days}</span></strong>
          <DeltaChip now={t.activeDays} before={p.activeDays} />
          <span className="rd-row-label">Active days</span>
        </div>
        <div className="rd-row tint-2">
          <strong className="rd-row-value">{t.xp}</strong>
          <DeltaChip now={t.xp} before={p.xp} />
          <span className="rd-row-label">XP earned</span>
        </div>
      </div>
    </article>
  );
}

/** Card 2: completion rate with a two-part bar (done vs still open). */
function CompletionCard({ t, p, previous }) {
  const missed = Math.max(0, t.expected - t.checkins);
  const total = Math.max(1, t.expected);
  return (
    <article className="rd-card">
      <h3 className="rd-card-title">Completion</h3>
      <div className="rd-headline">
        <strong className="rd-big">{t.rate}<span>%</span></strong>
        <span className="rd-since"><DeltaChip now={t.rate} before={p.rate} unit=" pts" /> vs {previous}</span>
      </div>
      <div className="rd-split" role="img" aria-label={`${t.checkins} check-ins done, ${missed} still open, of ${t.expected} planned`}>
        {t.checkins > 0 && <span className="rd-split-done" style={{ flexGrow: t.checkins / total }} />}
        {missed > 0 && <span className="rd-split-open" style={{ flexGrow: missed / total }} />}
        {t.expected === 0 && <span className="rd-split-open" style={{ flexGrow: 1 }} />}
      </div>
      <ul className="rd-legend" role="list">
        <li><span className="rd-key key-1" aria-hidden="true" />Done <strong>{t.checkins}</strong></li>
        <li><span className="rd-key key-open" aria-hidden="true" />Open <strong>{missed}</strong></li>
      </ul>
    </article>
  );
}

/** Card 3: semicircle gauge of everything done this period, split into check-ins, steps and challenge wins. */
function ActionsGauge({ t }) {
  const parts = [
    { key: 'key-1', stroke: 'var(--viz-1)', label: 'Check-ins', value: t.checkins },
    { key: 'key-2', stroke: 'var(--viz-2)', label: 'Steps', value: t.steps },
    { key: 'key-3', stroke: 'var(--viz-3)', label: 'Challenges won', value: t.wins }
  ];
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const radius = 70;
  const length = Math.PI * radius;
  // Round caps add half the stroke width (8) at each end, so the visible gap needs 16 + 4.
  const gap = total && parts.filter(part => part.value).length > 1 ? 20 : 0;
  let offset = 0;
  return (
    <article className="rd-card">
      <h3 className="rd-card-title">Actions</h3>
      <div className="rd-gauge-wrap">
        <figure className="rd-gauge" aria-label={`${total} actions: ${parts.map(part => `${part.value} ${part.label.toLowerCase()}`).join(', ')}`}>
          <svg viewBox="0 0 180 100" aria-hidden="true">
            <path d="M 20 90 A 70 70 0 0 1 160 90" className="rd-gauge-track" pathLength={length} />
            {total > 0 && parts.filter(part => part.value).map(part => {
              const size = (part.value / total) * length;
              const dash = Math.max(0.01, size - gap);
              const segment = (
                <path key={part.label} d="M 20 90 A 70 70 0 0 1 160 90" pathLength={length} stroke={part.stroke}
                  strokeDasharray={`${dash} ${length}`} strokeDashoffset={-offset} className="rd-gauge-seg" />
              );
              offset += size;
              return segment;
            })}
          </svg>
          <figcaption><strong>{total}</strong><span>Overall</span></figcaption>
        </figure>
        <ul className="rd-gauge-legend" role="list">
          {parts.map(part => (
            <li key={part.label}><span className={`rd-tick ${part.key}`} aria-hidden="true" /><strong>{part.value}</strong><span>{part.label}</span></li>
          ))}
        </ul>
      </div>
    </article>
  );
}

/** Bottom left: each goal's check-ins against what was planned, on one shared scale. */
function GoalPerformance({ report, previous }) {
  const goals = report.goals;
  const scale = niceMax(Math.max(1, ...goals.map(goal => goal.expected)));
  const ticks = Array.from({ length: 5 }, (_, index) => Math.round((scale / 4) * index));
  const moods = Object.entries(report.moods || {}).sort((a, b) => b[1] - a[1]);
  return (
    <article className="rd-card rd-perf">
      <h3 className="rd-card-title">Goal performance</h3>
      <div className="rd-headline rd-perf-head">
        <strong className="rd-big">{report.totals.rate}<span>%</span></strong>
        <p className="rd-perf-copy">
          {goals.length
            ? `Across ${plural(goals.length, 'goal')}, you checked in ${report.totals.checkins} of ${plural(report.totals.expected, 'planned time')} this ${report.label.toLowerCase().replace(/^last /, '')}.`
            : 'No active goals in this period yet. Set a goal to start your report.'}
        </p>
      </div>
      {goals.length > 0 && (
        <div className="rd-goal-plot">
          <ul className="rd-goal-list" role="list">
            {goals.map(goal => (
              <li key={goal._id} className="rd-goal">
                <span className="rd-goal-name"><span aria-hidden="true">{goal.emoji || '🎯'}</span>{goal.title}</span>
                <span className="rd-goal-track" title={`${goal.done} of ${goal.expected} check-ins · ${goal.rate}%`}>
                  <span className="rd-goal-plan" style={{ width: `${(goal.expected / scale) * 100}%` }} />
                  {goal.done > 0 && <span className="rd-goal-done" style={{ width: `${(Math.min(goal.done, scale) / scale) * 100}%` }} />}
                </span>
                <span className="rd-goal-value">{goal.done}/{goal.expected}</span>
              </li>
            ))}
          </ul>
          <div className="rd-goal-axis" aria-hidden="true">{ticks.map(tick => <span key={tick} style={{ left: `${(tick / scale) * 100}%` }}>{tick}</span>)}</div>
        </div>
      )}
      <ul className="rd-legend rd-card-foot" role="list">
        <li><span className="rd-key key-1" aria-hidden="true" />Check-ins done</li>
        <li><span className="rd-key key-open" aria-hidden="true" />Planned</li>
        <li className="rd-foot-meta"><Icon name="local_fire_department" size="16" />Best run <strong>{plural(report.totals.bestStreak, 'day')}</strong></li>
        {moods.length > 0 && <li className="rd-foot-meta">Mood {moods.map(([mood, count]) => <span key={mood} title={mood}>{MOODS[mood]} {count}</span>)}</li>}
      </ul>
      <span className="visually-hidden">Compared with the {previous}.</span>
    </article>
  );
}

/** Bottom right: check-ins (solid) and steps (striped) per day, week or month, stacked on one count axis. */
function ActivityStatistics({ series, bucketWord }) {
  const [hover, setHover] = useState(null);
  const max = niceMax(Math.max(1, ...series.map(item => item.checkins + item.steps)));
  const ticks = [max, max * 0.75, max / 2, max / 4, 0];
  const every = series.length > 20 ? 5 : series.length > 14 ? 2 : 1;
  const active = hover ?? null;
  return (
    <article className="rd-card rd-stats">
      <div className="rd-card-head">
        <h3 className="rd-card-title">Activity statistics</h3>
        <span className="rd-card-note">Per {bucketWord}</span>
      </div>
      <div className="rd-plot" onMouseLeave={() => setHover(null)}>
        <div className="rd-yaxis" aria-hidden="true">{ticks.map(tick => <span key={tick} style={{ bottom: `${(tick / max) * 100}%` }}>{Number.isInteger(tick) ? tick : tick.toFixed(1)}</span>)}</div>
        <div className="rd-columns" style={{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
          {ticks.map(tick => <span key={tick} className="rd-gridline" style={{ bottom: `${(tick / max) * 100}%` }} aria-hidden="true" />)}
          {series.map((item, index) => {
            const total = item.checkins + item.steps;
            return (
              <button
                key={item.from}
                type="button"
                className={`rd-col${active === index ? ' active' : ''}`}
                onMouseEnter={() => setHover(index)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
                aria-label={`${item.label}: ${plural(item.checkins, 'check-in')}, ${plural(item.steps, 'step')}, ${item.xp} XP`}
              >
                <span className="rd-col-track" aria-hidden="true">
                  {total > 0 && (
                    <span className="rd-stack" style={{ height: `max(6px, ${(total / max) * 100}%)` }}>
                      {item.steps > 0 && <span className="rd-seg rd-seg-steps" style={{ flexGrow: item.steps }} />}
                      {item.checkins > 0 && <span className="rd-seg rd-seg-checkins" style={{ flexGrow: item.checkins }} />}
                    </span>
                  )}
                </span>
                <span className="rd-xlabel" aria-hidden="true">{index % every === 0 || index === series.length - 1 || active === index ? item.short : ''}</span>
              </button>
            );
          })}
          {active !== null && series[active] && (
            <div
              className="rd-tooltip"
              role="status"
              style={{
                left: `${((active + 0.5) / series.length) * 100}%`,
                bottom: `calc(${(Math.max(series[active].checkins + series[active].steps, 0) / max) * 100}% + 14px)`,
                transform: `translateX(${active / series.length < 0.2 ? '-10%' : active / series.length > 0.8 ? '-90%' : '-50%'})`
              }}
            >
              <strong>{series[active].label}</strong>
              <span><i className="rd-key key-1" aria-hidden="true" />Check-ins<b>{series[active].checkins}</b></span>
              <span><i className="rd-key key-2 striped" aria-hidden="true" />Steps<b>{series[active].steps}</b></span>
              <span className="rd-tooltip-xp"><Icon name="bolt" size="14" />XP<b>{series[active].xp}</b></span>
            </div>
          )}
        </div>
      </div>
      <ul className="rd-legend rd-card-foot rd-legend-center" role="list">
        <li><span className="rd-key key-1" aria-hidden="true" />Check-ins</li>
        <li><span className="rd-key key-2 striped" aria-hidden="true" />Steps</li>
      </ul>
      <table className="visually-hidden">
        <caption>Activity per {bucketWord}</caption>
        <thead><tr><th scope="col">Period</th><th scope="col">Check-ins</th><th scope="col">Steps</th><th scope="col">XP</th></tr></thead>
        <tbody>{series.map(item => <tr key={item.from}><th scope="row">{item.label}</th><td>{item.checkins}</td><td>{item.steps}</td><td>{item.xp}</td></tr>)}</tbody>
      </table>
    </article>
  );
}

/** A year, month by month: days you showed up, check-ins, steps and XP, with the year's total. */
function MonthlyTable({ report }) {
  const rows = report.series;
  const total = rows.reduce((sum, row) => ({ activeDays: sum.activeDays + (row.activeDays || 0), checkins: sum.checkins + row.checkins, steps: sum.steps + row.steps, xp: sum.xp + row.xp }), { activeDays: 0, checkins: 0, steps: 0, xp: 0 });
  const best = Math.max(0, ...rows.map(row => row.activeDays || 0));
  return (
    <article className="rd-card rd-table-card" aria-labelledby="monthly-title">
      <h3 id="monthly-title" className="rd-card-title">{report.year} month by month</h3>
      <div className="rd-table-wrap">
        <table className="rd-table">
          <thead>
            <tr><th scope="col">Month</th><th scope="col">Days showed up</th><th scope="col">Check-ins</th><th scope="col">Steps</th><th scope="col">XP</th></tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.from} className={best && row.activeDays === best ? 'best' : undefined}>
                <th scope="row">{row.label.replace(/ \d{4}$/, '')}{best && row.activeDays === best ? <span className="rd-best-tag">Best</span> : null}</th>
                <td>
                  <span className="rd-days-cell">
                    <span className="rd-days-bar" aria-hidden="true"><span style={{ width: `${best ? ((row.activeDays || 0) / best) * 100 : 0}%` }} /></span>
                    {row.activeDays || 0}
                  </span>
                </td>
                <td>{row.checkins}</td>
                <td>{row.steps}</td>
                <td>{row.xp}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">Total</th><td>{total.activeDays}</td><td>{total.checkins}</td><td>{total.steps}</td><td>{total.xp}</td></tr>
          </tfoot>
        </table>
      </div>
    </article>
  );
}

/** Recent | 2027 | 2026 … — the years since the account started, newest first. */
function YearTabs({ years, view, onView }) {
  return (
    <div className="rd-year-tabs" role="tablist" aria-label="Report period">
      {['recent', ...years].map(value => (
        <button key={value} type="button" role="tab" aria-selected={String(view) === String(value)} className="rd-year-tab state-layer" onClick={() => onView(value)}>
          {value === 'recent' ? <><Icon name="history" size="18" />Recent</> : value}
        </button>
      ))}
    </div>
  );
}

/**
 * "Your 2026, wrapped" at the bottom of a year's tab.
 * A finished year shows its full record; this year stays locked until December,
 * with a countdown and a peek at the year so far.
 */
function YearWrapped({ year, today }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    setData(null);
    API.get('/reports/wrapped', { params: { year } }).then(response => { if (alive) setData(response.data); }).catch(() => {});
    return () => { alive = false; };
  }, [year, today]);
  if (!data) return null;

  const thisYear = Number(today.slice(0, 4));
  const current = year === thisYear;
  const unlocked = !current || Number(today.slice(5, 7)) === 12;

  if (!unlocked) {
    const unlock = new Date(Date.UTC(year, 11, 1));
    const daysLeft = Math.max(0, Math.ceil((unlock - new Date(`${today}T00:00:00Z`)) / 86400000));
    const elapsed = Math.round(((new Date(`${today}T00:00:00Z`) - new Date(Date.UTC(year, 0, 1))) / 86400000 + 1) / data.daysInYear * 100);
    return (
      <article className="rd-card rd-wrapped rd-wrapped-locked" aria-labelledby="wrapped-title">
        <div className="rd-wrapped-head">
          <div>
            <p className="rd-wrapped-eyebrow">🔒 Coming in December {year}</p>
            <h3 id="wrapped-title" className="rd-wrapped-title">Your {year}, wrapped</h3>
          </div>
          <span className="rd-wrapped-countdown"><strong>{daysLeft}</strong> {daysLeft === 1 ? 'day' : 'days'} to go</span>
        </div>
        <p className="rd-wrapped-caption">Your full {year} story (days you showed up, best streak, best month and top goal) unlocks on 1 December {year}. Keep showing up to make it a good one.</p>
        <div className="rd-wrapped-progress" role="img" aria-label={`${elapsed}% of ${year} has passed`}>
          <span style={{ width: `${Math.min(100, elapsed)}%` }} />
        </div>
        <dl className="rd-wrapped-stats rd-wrapped-peek">
          <div><dt>Days so far</dt><dd>{data.activeDays}<small>/{data.daysInYear}</small></dd></div>
          <div><dt>Best streak so far</dt><dd>🔥 {plural(data.longestStreak, 'day')}</dd></div>
          <div><dt>Check-ins so far</dt><dd>{data.checkins}</dd></div>
          <div><dt>XP so far</dt><dd>{data.xp}</dd></div>
        </dl>
      </article>
    );
  }

  if (!data.activeDays) {
    return (
      <article className="rd-card rd-wrapped rd-wrapped-empty" aria-labelledby="wrapped-title">
        <p className="rd-wrapped-eyebrow">🎆 Year wrapped</p>
        <h3 id="wrapped-title" className="rd-wrapped-title">Your {year}, wrapped</h3>
        <p className="rd-wrapped-caption">No check-ins in {year}, so there's nothing to wrap up yet.</p>
      </article>
    );
  }

  const top = Math.max(1, ...data.months.map(item => item.days));
  const share = Math.round((data.activeDays / data.daysInYear) * 100);
  return (
    <article className="rd-card rd-wrapped" aria-labelledby="wrapped-title">
      <div className="rd-wrapped-head">
        <div>
          <p className="rd-wrapped-eyebrow">🎆 Year wrapped{current ? ' · final on 31 December' : ''}</p>
          <h3 id="wrapped-title" className="rd-wrapped-title">Your {year}, wrapped</h3>
        </div>
      </div>
      <div className="rd-wrapped-hero">
        <strong className="rd-wrapped-big">{data.activeDays}<span>/{data.daysInYear}</span></strong>
        <span className="rd-wrapped-caption">days you showed up in {year} · {share}% of the year</span>
      </div>
      <dl className="rd-wrapped-stats">
        <div><dt>Best streak</dt><dd>🔥 {plural(data.longestStreak, 'day')}</dd></div>
        <div><dt>Check-ins</dt><dd>{data.checkins}</dd></div>
        <div><dt>Steps done</dt><dd>{data.steps}</dd></div>
        <div><dt>XP earned</dt><dd>{data.xp}</dd></div>
      </dl>
      <div className="rd-wrapped-months" role="img" aria-label={`Days you showed up each month in ${year}: ${data.months.map(item => `${item.month} ${item.days}`).join(', ')}`}>
        {data.months.map(item => (
          <span key={item.month} className="rd-wrapped-month" title={`${item.month}: ${plural(item.days, 'day')}`}>
            <span className="rd-wrapped-bar" style={{ height: `${Math.max(item.days ? 8 : 3, (item.days / top) * 100)}%` }} />
            <small>{item.month.slice(0, 1)}</small>
          </span>
        ))}
      </div>
      <p className="rd-wrapped-notes">
        {data.bestMonth && <span><Icon name="star" size="16" /><span>Best month: <b>{data.bestMonth.month}</b> ({plural(data.bestMonth.days, 'day')})</span></span>}
        {data.topGoal && <span><Icon name="flag" size="16" /><span>Top goal: <b>{data.topGoal.emoji ? `${data.topGoal.emoji} ` : ''}{data.topGoal.title}</b> ({plural(data.topGoal.checkins, 'check-in')})</span></span>}
      </p>
      {year === thisYear - 1 && <p className="rd-wrapped-fresh"><Icon name="restart_alt" size="16" />{thisYear} started fresh: your streak and year counter count from 1 January.</p>}
    </article>
  );
}

/** Progress report on Today, laid out as a dashboard: week to year, compared with the period before. */
export default function ReportCard({ snapshot }) {
  const { notify } = useApp();
  const accent = accentHex(useTheme().accent);
  const [pdfBusy, setPdfBusy] = useState(false);
  const { user } = useAuth();
  const [range, setRange] = useState(readRange);
  const today = useToday();
  // Every year since the account started, newest first (at least this year).
  const thisYear = Number(today.slice(0, 4));
  const firstYear = Math.min(thisYear, new Date(user?.createdAt || Date.now()).getFullYear());
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, index) => thisYear - index);
  const [view, setView] = useState(() => { try { return window.localStorage.getItem(VIEW_KEY) || 'recent'; } catch { return 'recent'; } });
  const year = view !== 'recent' && years.includes(Number(view)) ? Number(view) : null;
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const meta = year
    ? { value: 'year', label: String(year), previous: `same days in ${year - 1}` }
    : REPORT_RANGES.find(item => item.value === range) || REPORT_RANGES[0];

  // Only the latest request may fill the report: switching tabs quickly must not show an older answer.
  const latest = useRef(0);
  const load = useCallback(async (value, forYear) => {
    const ticket = latest.current + 1;
    latest.current = ticket;
    setLoading(true);
    setError('');
    try {
      const response = await API.get('/reports', { params: forYear ? { year: forYear } : { range: value } });
      if (ticket === latest.current) setReport(response.data);
    } catch (loadError) {
      if (ticket === latest.current) setError(apiError(loadError, 'Could not load your report.'));
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, []);
  useEffect(() => { load(range, year); }, [range, year, load, today]);
  const chooseView = value => {
    setView(String(value));
    try { window.localStorage.setItem(VIEW_KEY, String(value)); } catch { /* not remembered */ }
  };

  const choose = value => {
    setRange(value);
    try { window.localStorage.setItem(RANGE_KEY, value); } catch { /* not remembered */ }
  };

  const downloadPdf = async () => {
    if (!report) return;
    setPdfBusy(true);
    try {
      const { downloadReportPdf } = await import('../lib/reportPdf');
      const filename = await downloadReportPdf({ report, rangeMeta: { label: meta.label === 'Week' ? 'Weekly' : meta.label, previous: meta.previous }, snapshot, accent });
      notify(`Saved ${filename}`);
    } catch {
      notify('Could not create the PDF. Try again.');
    } finally {
      setPdfBusy(false);
    }
  };

  const t = report?.totals;
  const p = report?.previousTotals;
  const bucketWord = year ? 'month' : range === 'quarter' ? 'week' : ['half', 'year'].includes(range) ? 'month' : 'day';

  return (
    <section className="report-card report-dash" aria-labelledby="report-title" aria-busy={loading}>
      <ReportHeader report={report} range={range} onRange={choose} onExport={downloadPdf} exporting={pdfBusy} disabled={!report || loading} year={year} />
      <YearTabs years={years} view={year || 'recent'} onView={chooseView} />

      {error && <p className="inline-error" role="alert"><Icon name="error" />{error} <button type="button" className="link-btn" onClick={() => load(range, year)}>Try again</button></p>}
      {!report && loading && <Spinner label="Building your report" />}


      {report && (
        <div className={`rd-body${loading ? ' is-loading' : ''}`}>
          <div className="rd-top">
            <ActivityCard t={t} p={p} />
            <CompletionCard t={t} p={p} previous={meta.previous} />
            <ActionsGauge t={t} />
          </div>
          <div className="rd-bottom">
            <GoalPerformance report={report} previous={meta.previous} />
            <ActivityStatistics series={report.series} bucketWord={bucketWord} />
          </div>
          {year && <MonthlyTable report={report} />}
          {year && <YearWrapped year={year} today={today} />}
        </div>
      )}
    </section>
  );
}
