import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { API } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { apiError, formatDate, relativeTime } from '../lib/format';
import { Avatar, ErrorBanner, Icon, LinearProgress, Spinner, TextField } from '../components/ui';

export const SUPPORT_ROLES = [
  { value: 'mentor', label: 'Mentor', icon: 'school' },
  { value: 'career_coach', label: 'Career coach', icon: 'work' },
  { value: 'accountability_buddy', label: 'Accountability buddy', icon: 'handshake' }
];
export const roleLabel = value => SUPPORT_ROLES.find(role => role.value === value)?.label || 'Mentor';
const STATUS = {
  on_track: { label: 'On track', icon: 'check_circle', className: 'tag-success' },
  needs_attention: { label: 'Needs attention', icon: 'error', className: 'tag-warning' },
  ahead: { label: 'Ahead of plan', icon: 'rocket_launch', className: 'tag-primary' }
};
const today = () => new Date(new Date().toDateString());
const toInput = date => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromInput = value => new Date(`${value}T00:00:00`).toISOString();
const stepState = step => {
  if (step.done) return { label: 'Done', className: 'done' };
  if (!step.dueDate) return { label: 'No date', className: '' };
  const days = Math.round((new Date(step.dueDate) - today()) / 86400000);
  if (days < 0) return { label: `${-days} day${days === -1 ? '' : 's'} overdue`, className: 'overdue' };
  if (days <= 3) return { label: days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`, className: 'soon' };
  return { label: `Due ${formatDate(step.dueDate, { day: 'numeric', month: 'short' })}`, className: '' };
};

/* ---------- /mentorship: everyone you work with ---------- */
export function MentorshipList() {
  const { notify } = useApp();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { API.get('/mentorships').then(response => setData(response.data)).catch(loadError => setError(apiError(loadError, 'Could not load your mentoring.'))); }, []);
  useEffect(() => { load(); }, [load]);

  const row = (item, other, subtitle) => (
    <li key={item._id}>
      <button type="button" className="card mentorship-row state-layer" onClick={() => item.status === 'active' ? navigate(`/mentorship/${item._id}`) : notify('Waiting for them to accept the invite.')}>
        <Avatar name={other?.name || item.mentorEmail} src={other?.avatar} />
        <span className="list-item-content">
          <span className="list-item-headline">{item.goal?.emoji || '🎯'} {item.goal?.title}</span>
          <span className="list-item-supporting">{subtitle}</span>
        </span>
        {item.status === 'invited' ? <span className="tag">Invite sent</span> : item.lastReview ? <span className={`tag ${STATUS[item.lastReview.status].className}`}>{STATUS[item.lastReview.status].label}</span> : <Icon name="chevron_right" />}
      </button>
    </li>
  );

  if (error) return <div className="page"><ErrorBanner message={error} onRetry={load} /></div>;
  if (!data) return <Spinner label="Loading" />;
  return (
    <div className="page mentorship-page">
      <header className="page-header">
        <div>
          <h1 className="headline-medium">Mentoring <span className="italic-accent">&amp; reviews.</span></h1>
          <p className="body-large text-variant">The people helping you, the people you help, and your shared goals.</p>
        </div>
        <Link to="/community" className="btn btn-filled state-layer"><Icon name="person_add" />Invite someone</Link>
      </header>
      {data.invites.length > 0 && (
        <section className="card mentorship-invites">
          <h2 className="title-medium card-title">Invites for you</h2>
          <p className="body-small text-variant">Open the link in your invite email to accept.</p>
          <ul className="list" role="list">
            {data.invites.map(invite => <li key={invite._id} className="list-item"><Avatar name={invite.member?.name} src={invite.member?.avatar} size="sm" /><span className="list-item-content"><span className="list-item-headline">{invite.member?.name} invited you to be their {roleLabel(invite.supporterRole).toLowerCase()}</span><span className="list-item-supporting">{invite.goal?.emoji} {invite.goal?.title}</span></span></li>)}
          </ul>
        </section>
      )}
      <section aria-labelledby="supporting-me">
        <h2 id="supporting-me" className="section-label">Supporting you</h2>
        {!data.asMember.length ? <p className="body-medium text-variant">No one yet. Invite a mentor, career coach or accountability buddy from Community.</p>
          : <ul className="mentorship-list" role="list">{data.asMember.map(item => row(item, item.mentor, `${roleLabel(item.supporterRole)} · ${item.mentor?.name || item.mentorEmail}${item.goal ? ` · ${item.goal.done}/${item.goal.steps} steps` : ''}`))}</ul>}
      </section>
      <section aria-labelledby="i-support">
        <h2 id="i-support" className="section-label">You support</h2>
        {!data.asMentor.length ? <p className="body-medium text-variant">When someone invites you, their shared goal appears here.</p>
          : <ul className="mentorship-list" role="list">{data.asMentor.map(item => row(item, item.member, `You’re their ${roleLabel(item.supporterRole).toLowerCase()} · ${item.member?.name}${item.goal ? ` · ${item.goal.done}/${item.goal.steps} steps` : ''}`))}</ul>}
      </section>
    </div>
  );
}

/* ---------- /mentorship/accept?token=… ---------- */
export function MentorshipAccept() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  useEffect(() => {
    const token = params.get('token') || '';
    if (!/^[a-f0-9]{64}$/.test(token)) { setError('This invite link is incomplete. Open it again from the email.'); return; }
    API.post('/mentorships/accept', { token })
      .then(response => navigate(`/mentorship/${response.data.id}`, { replace: true }))
      .catch(acceptError => setError(apiError(acceptError, 'Could not accept the invite.')));
  }, [params, navigate]);
  return (
    <div className="page">
      {error ? (
        <section className="card mentorship-accept-error">
          <h1 className="title-large">We couldn’t accept this invite</h1>
          <p className="body-medium text-variant">{error}</p>
          <Link to="/mentorship" className="btn btn-filled state-layer">Go to Mentoring</Link>
        </section>
      ) : <Spinner label="Accepting your invite" />}
    </div>
  );
}

/* ---------- /mentorship/:id — the shared review page ---------- */
export function MentorshipReview() {
  const { id } = useParams();
  const { notify } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState({ title: '', dueDate: '' });
  const [review, setReview] = useState({ status: 'on_track', note: '' });
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => { API.get(`/mentorships/${id}`).then(response => setData(response.data)).catch(loadError => setError(apiError(loadError, 'Could not load this review.'))); }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (key, action, done) => {
    setBusy(key);
    try { const response = await action(); if (done) done(response); load(); } catch (runError) { notify(apiError(runError, 'Something went wrong.')); } finally { setBusy(''); }
  };
  const addStep = event => {
    event.preventDefault();
    if (step.title.trim().length < 2 || !step.dueDate) { notify('Add a step and its due date.'); return; }
    run('add', () => API.post(`/mentorships/${id}/steps`, { title: step.title.trim(), dueDate: fromInput(step.dueDate) }), () => { setStep({ title: '', dueDate: '' }); notify('Step added to their goal'); });
  };
  const postReview = event => {
    event.preventDefault();
    run('review', () => API.post(`/mentorships/${id}/reviews`, { status: review.status, note: review.note.trim() }), () => { setReview({ status: 'on_track', note: '' }); notify('Review posted'); });
  };

  if (error) return <div className="page"><ErrorBanner message={error} onRetry={load} /></div>;
  if (!data) return <Spinner label="Loading review" />;
  const { goal, role, member, mentor, days, reviews } = data;
  const isSupporter = role === 'mentor';
  const label = roleLabel(data.supporterRole);
  const steps = goal.todos.slice().sort((a, b) => (a.dueDate ? new Date(a.dueDate) : Infinity) - (b.dueDate ? new Date(b.dueDate) : Infinity));
  const doneCount = steps.filter(s => s.done).length;
  const overdue = steps.filter(s => stepState(s).className === 'overdue').length;
  const start = new Date(goal.startDate); const end = goal.endDate ? new Date(goal.endDate) : null;
  const timeline = end ? Math.max(0, Math.min(100, Math.round(((Date.now() - start) / (end - start)) * 100))) : 0;

  return (
    <div className="page review-page">
      <Link to="/mentorship" className="btn btn-text state-layer review-back"><Icon name="arrow_back" />Mentoring</Link>
      <header className="card review-head">
        <span className="review-emoji" aria-hidden="true">{goal.emoji || '🎯'}</span>
        <div className="review-head-text">
          <p className="label-medium text-variant">{isSupporter ? `You’re ${member.name.split(' ')[0]}’s ${label.toLowerCase()}` : `${label}: ${mentor?.name || data.mentorEmail}`}</p>
          <h1 className="headline-small">{goal.title}</h1>
          <p className="body-small text-variant">{formatDate(start, { day: 'numeric', month: 'short', year: 'numeric' })}{end ? ` – ${formatDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''} · {member.name}{member.streak ? ` · 🔥 ${member.streak}-day streak` : ''}</p>
        </div>
        {reviews[0] && <span className={`tag ${STATUS[reviews[0].status].className}`}><Icon name={STATUS[reviews[0].status].icon} />{STATUS[reviews[0].status].label}</span>}
      </header>

      <section className="review-stats">
        <div className="card review-stat"><span className="body-small text-variant">Steps done</span><strong className="title-large">{doneCount}/{steps.length}</strong><LinearProgress value={steps.length ? (doneCount / steps.length) * 100 : 0} label="Steps done" /></div>
        <div className="card review-stat"><span className="body-small text-variant">Time used</span><strong className="title-large">{timeline}%</strong><LinearProgress value={timeline} label="Time used" /></div>
        <div className="card review-stat"><span className="body-small text-variant">Overdue steps</span><strong className={`title-large${overdue ? ' text-error' : ''}`}>{overdue}</strong><span className="body-small text-variant">{overdue ? 'Worth a nudge' : 'All on time'}</span></div>
        <div className="card review-stat"><span className="body-small text-variant">Active days · 4 weeks</span><strong className="title-large">{days.filter(d => d.active).length}/28</strong>
          <span className="review-dots" aria-hidden="true">{days.map(d => <span key={d.date} className={d.active ? 'on' : ''} title={d.date} />)}</span></div>
      </section>

      <section className="card review-steps" aria-labelledby="steps-title">
        <h2 id="steps-title" className="title-medium card-title">Steps to get there</h2>
        {!steps.length && <p className="body-medium text-variant">{isSupporter ? 'Add the first step below — each one gets a due date.' : `Waiting for your ${label.toLowerCase()} to add the steps.`}</p>}
        <ol className="review-step-list" role="list">
          {steps.map(item => {
            const state = stepState(item);
            const mine = isSupporter && item.addedByName === mentor?.name;
            return (
              <li key={item._id} className={`review-step ${state.className}`}>
                {!isSupporter
                  ? <input type="checkbox" className="checkbox" checked={Boolean(item.done)} aria-label={`Mark “${item.title}” ${item.done ? 'not done' : 'done'}`} disabled={busy === item._id} onChange={() => run(item._id, () => API.patch(`/goals/${goal._id}/todos/${item._id}`, { done: !item.done }))} />
                  : <Icon name={item.done ? 'check_circle' : 'radio_button_unchecked'} filled={item.done} />}
                {editing === item._id ? (
                  <form className="review-step-edit" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); run(item._id, () => API.patch(`/mentorships/${id}/steps/${item._id}`, { title: form.get('title'), dueDate: fromInput(form.get('due')) }), () => setEditing(null)); }}>
                    <input className="field-control" name="title" defaultValue={item.title} maxLength={200} aria-label="Step" />
                    <input className="field-control" type="date" name="due" defaultValue={item.dueDate ? toInput(item.dueDate) : ''} aria-label="Due date" required />
                    <button type="submit" className="btn btn-filled btn-sm state-layer">Save</button>
                    <button type="button" className="btn btn-text btn-sm state-layer" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <span className="review-step-text"><span className="body-medium">{item.title}</span>{item.addedByName && <span className="step-by">from {item.addedByName}</span>}</span>
                    <span className={`review-step-due ${state.className}`}>{state.label}</span>
                    {mine && !item.done && (
                      <span className="review-step-actions">
                        <button type="button" className="icon-btn state-layer" onClick={() => setEditing(item._id)} aria-label={`Edit ${item.title}`}><Icon name="edit" /></button>
                        <button type="button" className="icon-btn state-layer" onClick={() => run(item._id, () => API.delete(`/mentorships/${id}/steps/${item._id}`))} aria-label={`Remove ${item.title}`}><Icon name="delete" /></button>
                      </span>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {isSupporter && (
          <form className="review-add-step" onSubmit={addStep}>
            <TextField label="New step" value={step.title} onChange={event => setStep(current => ({ ...current, title: event.target.value }))} maxLength={200} placeholder="e.g. Send three applications" />
            <TextField label="Due date" type="date" value={step.dueDate} min={toInput(new Date())} onChange={event => setStep(current => ({ ...current, dueDate: event.target.value }))} />
            <button type="submit" className="btn btn-filled state-layer" disabled={busy === 'add'}><Icon name="add" />{busy === 'add' ? 'Adding…' : 'Add step'}</button>
          </form>
        )}
      </section>

      <section className="card review-reviews" aria-labelledby="reviews-title">
        <h2 id="reviews-title" className="title-medium card-title">Reviews</h2>
        {isSupporter && (
          <form className="review-form" onSubmit={postReview}>
            <div className="segmented segmented-block" role="radiogroup" aria-label="How is it going?">
              {Object.entries(STATUS).map(([value, item]) => (
                <button key={value} type="button" role="radio" aria-checked={review.status === value} className="state-layer" onClick={() => setReview(current => ({ ...current, status: value }))}><Icon name={item.icon} />{item.label}</button>
              ))}
            </div>
            <TextField as="textarea" rows={3} label="Your review" value={review.note} onChange={event => setReview(current => ({ ...current, note: event.target.value }))} maxLength={1000} placeholder="What’s going well, and what should they focus on next?" />
            <div className="form-actions"><button type="submit" className="btn btn-filled state-layer" disabled={busy === 'review'}><Icon name="rate_review" />{busy === 'review' ? 'Posting…' : 'Post review'}</button></div>
          </form>
        )}
        {!reviews.length ? <p className="body-medium text-variant">{isSupporter ? 'No reviews yet — post the first one above.' : `Your ${label.toLowerCase()}’s reviews will appear here.`}</p> : (
          <ul className="review-list" role="list">
            {reviews.map(item => (
              <li key={item._id} className="review-item">
                <Avatar name={item.author?.name} src={item.author?.avatar} size="sm" />
                <span className="review-item-body">
                  <span className="review-item-head"><strong className="title-small">{item.author?.name}</strong><span className={`tag ${STATUS[item.status].className}`}><Icon name={STATUS[item.status].icon} />{STATUS[item.status].label}</span><span className="body-small text-variant">{relativeTime(item.createdAt)}</span></span>
                  {item.note && <p className="body-medium">{item.note}</p>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
