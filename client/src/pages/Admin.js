import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { API, useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { ConfirmDialog, ErrorBanner, Icon, Spinner, Switch, TextField } from '../components/ui';
import { apiError } from '../lib/format';

/* Admin dashboard: traffic (visits, pages, time on page), members, store orders and update announcements. */
const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' }
];
const PAGE_NAMES = {
  '/': 'Landing page', '/today': 'Goal Logs', '/board': 'Vision board', '/goals': 'Todo', '/friends': 'Friends', '/inbox': 'Daily reminders',
  '/challenge': 'Challenge', '/community': 'Community', '/profile': 'Profile', '/leaderboard': 'Leaderboard', '/store': 'Store',
  '/auth': 'Sign in / sign up', '/changelog': 'Changelog', '/privacy': 'Privacy', '/admin': 'Admin', '/mentorship': 'Mentoring'
};
const naira = amount => `₦${Number(amount || 0).toLocaleString('en-NG')}`;
const duration = seconds => {
  if (!seconds) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
const shortDate = key => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Delta({ now, before }) {
  if (!before) return null;
  const change = Math.round(((now - before) / before) * 100);
  const up = change >= 0;
  return <span className={`ad-delta ${up ? 'up' : 'down'}`}><Icon name={up ? 'north_east' : 'south_east'} size="14" />{Math.abs(change)}%<span className="visually-hidden"> vs previous period</span></span>;
}

function Stat({ label, value, icon, children }) {
  return (
    <div className="ad-stat">
      <span className="ad-stat-label"><Icon name={icon} size="18" />{label}</span>
      <strong className="ad-stat-value">{value}</strong>
      {children}
    </div>
  );
}

/** Visits per day: one series, bars with a hover tooltip and a table view. */
function VisitsChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(4, ...series.map(day => day.visits));
  const nice = Math.ceil(max / 4) * 4;
  const width = 100 / series.length;
  return (
    <figure className="ad-chart">
      <div className="ad-chart-plot" onMouseLeave={() => setHover(null)}>
        <div className="ad-chart-grid" aria-hidden="true">
          {[nice, nice / 2, 0].map(value => <span key={value}><em>{value}</em></span>)}
        </div>
        <div className="ad-chart-bars" role="img" aria-label={`Visits per day, highest ${max}`}>
          {series.map((day, index) => (
            <span key={day.date} className={`ad-bar-slot${hover === index ? ' on' : ''}`} style={{ width: `${width}%` }} onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} tabIndex={-1}>
              <span className="ad-bar" style={{ height: `${(day.visits / nice) * 100}%` }} />
            </span>
          ))}
        </div>
        {hover !== null && series[hover] && (
          <div className="ad-tip" style={{ left: `${(hover + 0.5) * width}%` }}>
            <strong>{shortDate(series[hover].date)}</strong>
            <span>{series[hover].visits} visits · {series[hover].views} page views</span>
          </div>
        )}
      </div>
      <div className="ad-chart-axis" aria-hidden="true">
        <span>{shortDate(series[0].date)}</span><span>{shortDate(series[Math.floor(series.length / 2)].date)}</span><span>{shortDate(series[series.length - 1].date)}</span>
      </div>
      <details className="ad-table-toggle">
        <summary>Show as table</summary>
        <table className="ad-table">
          <thead><tr><th scope="col">Day</th><th scope="col">Visits</th><th scope="col">Page views</th></tr></thead>
          <tbody>{series.map(day => <tr key={day.date}><td>{shortDate(day.date)}</td><td>{day.visits}</td><td>{day.views}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

function PagesTable({ pages }) {
  const [sort, setSort] = useState('time');
  const sorted = [...pages].sort((a, b) => (sort === 'time' ? b.totalSeconds - a.totalSeconds : sort === 'avg' ? b.avgSeconds - a.avgSeconds : b.views - a.views));
  const top = Math.max(1, ...sorted.map(row => (sort === 'views' ? row.views : sort === 'avg' ? row.avgSeconds : row.totalSeconds)));
  const metric = row => (sort === 'views' ? row.views : sort === 'avg' ? row.avgSeconds : row.totalSeconds);
  return (
    <section className="card ad-card" aria-labelledby="ad-pages-title">
      <div className="ad-card-head">
        <h2 id="ad-pages-title" className="title-large">Pages</h2>
        <div className="ad-seg" role="radiogroup" aria-label="Sort pages by">
          {[['time', 'Most time'], ['avg', 'Longest visits'], ['views', 'Most viewed']].map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={sort === value} className={`ad-seg-btn${sort === value ? ' on' : ''}`} onClick={() => setSort(value)}>{label}</button>
          ))}
        </div>
      </div>
      {sorted.length === 0 ? <p className="body-medium text-variant">No page views yet. They’ll appear as people visit.</p> : (
        <table className="ad-table ad-pages">
          <thead><tr><th scope="col">Page</th><th scope="col">Views</th><th scope="col">Avg time</th><th scope="col">Total time</th></tr></thead>
          <tbody>
            {sorted.map(row => (
              <tr key={row.path}>
                <th scope="row">
                  <span className="ad-page-name">{PAGE_NAMES[row.path] || row.path}</span>
                  <span className="ad-page-path">{row.path}</span>
                  <span className="ad-inline-bar" aria-hidden="true"><span style={{ width: `${(metric(row) / top) * 100}%` }} /></span>
                </th>
                <td>{row.views.toLocaleString()}</td>
                <td>{duration(row.avgSeconds)}</td>
                <td>{duration(row.totalSeconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const LINK = /\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)'"\]])/gi;

const hasLink = text => new RegExp(LINK.source, 'i').test(text); // fresh regex: a shared /g regex remembers its position

/** Shows the message as it will read in the email: paragraphs, line breaks and highlighted links. */
function MessagePreview({ text }) {
  const paragraphs = text.trim().split(/\n{2,}/);
  const withLinks = line => line.split(LINK).map((part, index) => (index % 2
    ? <a key={index} href={/^www\./i.test(part) ? `https://${part}` : part} target="_blank" rel="noopener noreferrer">{part}</a>
    : part));
  return (
    <div className="ad-preview" aria-label="Email preview">
      <span className="label-small text-variant">Preview</span>
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph.split('\n').map((line, lineIndex) => <React.Fragment key={lineIndex}>{lineIndex > 0 && <br />}{withLinks(line)}</React.Fragment>)}</p>
      ))}
    </div>
  );
}

/** Live check that email can be sent (tests the mail login; sends nothing). */
function EmailStatus() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let alive = true;
    API.get('/admin/email-status').then(({ data }) => alive && setStatus(data)).catch(() => alive && setStatus({ ok: false, error: 'Could not check email right now.' }));
    return () => { alive = false; };
  }, []);
  if (!status) return <p className="ad-mail-status body-small text-variant"><Icon name="hourglass_empty" size="18" />Checking email…</p>;
  return status.ok
    ? <p className="ad-mail-status ok body-small"><Icon name="check_circle" size="18" />Email is working · sending from {status.from}</p>
    : <p className="ad-warn"><Icon name="warning" size="18" />Email can’t send right now: {status.error}</p>;
}

function Broadcast({ members, emailReady }) {
  const { notify } = useApp();
  const [form, setForm] = useState({ subject: '', message: '', email: true, app: true });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => { setForm(current => ({ ...current, [key]: value })); setError(''); };
  const valid = form.subject.trim().length >= 3 && form.message.trim().length >= 2 && (form.email || form.app);
  const missing = form.subject.trim().length < 3 ? 'Add a subject (at least 3 characters) to send.' : form.message.trim().length < 2 ? 'Write a message to send.' : !(form.email || form.app) ? 'Turn on email, in-app or both.' : '';

  const send = async test => {
    setBusy(true);
    setError('');
    try {
      const { data } = await API.post('/admin/broadcast', { ...form, subject: form.subject.trim(), message: form.message.trim(), test });
      notify(test ? 'Test sent to you' : `Sending to ${data.emails} by email and ${data.inApp} in the app`);
      if (!test) setForm({ subject: '', message: '', email: true, app: true });
    } catch (sendError) {
      setError(apiError(sendError, 'Could not send the update.'));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <section className="card ad-card" aria-labelledby="ad-mail-title">
      <div className="ad-card-head">
        <h2 id="ad-mail-title" className="title-large">Send an update</h2>
        <span className="body-small text-variant">{members.updatesOn} of {members.total} members get update emails</span>
      </div>
      <p className="body-medium text-variant">Share new features, events or news. Every email has a one-click unsubscribe; in-app messages also reach phones with notifications on.</p>
      {emailReady ? <EmailStatus /> : <p className="ad-warn"><Icon name="warning" size="18" />Email isn’t set up on the server yet, so only in-app messages will go out.</p>}
      <TextField label="Subject" value={form.subject} onChange={event => set('subject', event.target.value)} maxLength={120} placeholder="New: live leaderboard and monthly prizes" />
      <TextField label="Message" as="textarea" rows={6} value={form.message} onChange={event => set('message', event.target.value)} maxLength={5000} counter={`${form.message.length}/5000`} help="Blank lines start a new paragraph. Web links (https://… or www.…) become clickable. In-app messages show the first 300 characters." />
      {hasLink(form.message) && <MessagePreview text={form.message} />}
      <div className="ad-channels">
        <label htmlFor="ad-email"><Switch id="ad-email" checked={form.email} onChange={value => set('email', value)} /><span>Email</span></label>
        <label htmlFor="ad-app"><Switch id="ad-app" checked={form.app} onChange={value => set('app', value)} /><span>In-app + phone notification</span></label>
      </div>
      {missing && (form.subject || form.message) && <p className="body-small text-variant">{missing}</p>}
      {error && <p className="ad-warn" role="alert"><Icon name="error" size="18" />{error}</p>}
      <div className="ad-actions">
        <button type="button" className="btn btn-outlined state-layer" onClick={() => send(true)} disabled={!valid || busy}><Icon name="science" />Send test to me</button>
        <button type="button" className="btn btn-filled state-layer" onClick={() => setConfirm(true)} disabled={!valid || busy}><Icon name="campaign" />Send to everyone</button>
      </div>
      {confirm && (
        <ConfirmDialog title="Send this update to everyone?" confirmLabel="Send now" onConfirm={() => send(false)} onClose={() => setConfirm(false)} busy={busy}>
          “{form.subject.trim()}” goes to {form.email ? `${members.updatesOn} members by email` : ''}{form.email && form.app ? ' and ' : ''}{form.app ? `${members.total} members in the app` : ''}. This can’t be undone.
        </ConfirmDialog>
      )}
    </section>
  );
}

function Orders({ store, onShip }) {
  return (
    <section className="card ad-card" aria-labelledby="ad-orders-title">
      <div className="ad-card-head">
        <h2 id="ad-orders-title" className="title-large">Store orders</h2>
        <span className="body-small text-variant">{store.paidOrders} paid · {naira(store.revenue)} in this period</span>
      </div>
      {store.orders.length === 0 ? <p className="body-medium text-variant">No orders yet.</p> : (
        <ul className="ad-orders" role="list">
          {store.orders.map(order => (
            <li key={order._id} className="ad-order">
              <span className="ad-order-main">
                <strong>{order.customer.name} · {naira(order.total)}</strong>
                <span>{order.items.join(', ')}</span>
                <span className="ad-order-meta">{order.customer.phone} · {order.customer.city}, {order.customer.state} · {new Date(order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
              </span>
              <span className={`ad-status ${order.status}`}>{order.status}</span>
              {order.status === 'paid' && <button type="button" className="btn btn-tonal btn-sm state-layer" onClick={() => onShip(order, 'shipped')}><Icon name="local_shipping" />Shipped</button>}
              {order.status === 'shipped' && <button type="button" className="btn btn-tonal btn-sm state-layer" onClick={() => onShip(order, 'delivered')}><Icon name="done_all" />Delivered</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const { notify } = useApp();
  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setData((await API.get('/admin/dashboard', { params: { days } })).data); } catch (loadError) { setError(apiError(loadError, 'Could not load the dashboard.')); }
  }, [days]);
  useEffect(() => { if (user?.isAdmin) load(); }, [load, user?.isAdmin]);

  const ship = async (order, status) => {
    try {
      await API.patch(`/admin/orders/${order._id}`, { status });
      notify(`Order marked ${status}`);
      load();
    } catch (shipError) { notify(apiError(shipError, 'Could not update the order.')); }
  };

  if (user && !user.isAdmin) return <Navigate to="/board" replace />;
  const traffic = data?.traffic;
  const topDevice = data?.devices?.[0];
  const deviceTotal = (data?.devices || []).reduce((sum, row) => sum + row.views, 0);

  return (
    <div className="page ad-page">
      <header className="page-header">
        <div>
          <h1 className="headline-medium">Admin</h1>
          <p className="body-large text-variant">Traffic, members, store and announcements.</p>
        </div>
        <div className="ad-seg" role="radiogroup" aria-label="Period">
          {PERIODS.map(item => <button key={item.value} type="button" role="radio" aria-checked={days === item.value} className={`ad-seg-btn${days === item.value ? ' on' : ''}`} onClick={() => setDays(item.value)}>{item.label}</button>)}
        </div>
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}
      {!data && !error && <div className="ad-loading"><Spinner /></div>}

      {data && (
        <>
          <div className="ad-stats">
            <Stat label="Visits" icon="travel_explore" value={traffic.visits.toLocaleString()}><Delta now={traffic.visits} before={traffic.visitsBefore} /></Stat>
            <Stat label="Unique visitors" icon="person_search" value={traffic.visitors.toLocaleString()} />
            <Stat label="Page views" icon="pageview" value={traffic.views.toLocaleString()}><Delta now={traffic.views} before={traffic.viewsBefore} /></Stat>
            <Stat label="Avg time per visit" icon="timer" value={duration(traffic.avgVisitSeconds)} />
            <Stat label="Members" icon="group" value={data.members.total.toLocaleString()}><span className="ad-stat-sub">+{data.members.new} new</span></Stat>
            <Stat label="Store revenue" icon="payments" value={naira(data.store.revenue)}><span className="ad-stat-sub">{data.store.paidOrders} orders</span></Stat>
          </div>

          <section className="card ad-card" aria-labelledby="ad-traffic-title">
            <div className="ad-card-head">
              <h2 id="ad-traffic-title" className="title-large">Visits per day</h2>
              <span className="body-small text-variant">{data.members.active} members checked in this period</span>
            </div>
            <VisitsChart series={traffic.series} />
          </section>

          <div className="ad-grid">
            <PagesTable pages={data.pages} />
            <div className="ad-col">
              <section className="card ad-card" aria-labelledby="ad-devices-title">
                <h2 id="ad-devices-title" className="title-large">Devices</h2>
                {deviceTotal === 0 ? <p className="body-medium text-variant">No data yet.</p> : (
                  <ul className="ad-list" role="list">
                    {data.devices.map(row => (
                      <li key={row.device}>
                        <span className="ad-list-name"><Icon name={row.device === 'mobile' ? 'smartphone' : row.device === 'tablet' ? 'tablet' : 'computer'} size="18" />{row.device}</span>
                        <span className="ad-inline-bar" aria-hidden="true"><span style={{ width: `${(row.views / deviceTotal) * 100}%` }} /></span>
                        <span className="ad-list-value">{Math.round((row.views / deviceTotal) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                )}
                {topDevice && <p className="body-small text-variant">Most visits come from {topDevice.device}.</p>}
              </section>
              <section className="card ad-card" aria-labelledby="ad-ref-title">
                <h2 id="ad-ref-title" className="title-large">Where visitors come from</h2>
                {data.referrers.length === 0 ? <p className="body-medium text-variant">Mostly direct visits so far.</p> : (
                  <ul className="ad-list" role="list">
                    {data.referrers.map(row => <li key={row.host}><span className="ad-list-name"><Icon name="link" size="18" />{row.host}</span><span className="ad-list-value">{row.views}</span></li>)}
                  </ul>
                )}
              </section>
            </div>
          </div>

          <div className="ad-grid">
            <Broadcast members={data.members} emailReady={data.email.configured} />
            <Orders store={data.store} onShip={ship} />
          </div>
        </>
      )}
    </div>
  );
}
