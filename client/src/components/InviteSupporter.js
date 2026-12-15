import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { apiError } from '../lib/format';
import { Avatar, Dialog, Icon, TextField } from './ui';
import { SUPPORT_ROLES, roleLabel } from '../pages/Mentorship';

const toInput = date => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Invite your own mentor, career coach or accountability buddy by email, for one shared goal. */
function InviteDialog({ initialRole, onClose, onSent }) {
  const { notify } = useApp();
  const [goals, setGoals] = useState([]);
  const [form, setForm] = useState({ role: initialRole || 'mentor', email: '', goalId: '', newTitle: '', endDate: toInput(new Date(Date.now() + 90 * 86400000)) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  const set = (key, value) => { setForm(current => ({ ...current, [key]: value })); setError(''); };

  useEffect(() => { API.get('/goals', { params: { status: 'active' } }).then(response => setGoals(response.data.goals || [])).catch(() => {}); }, []);

  const submit = async event => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError('Enter their email address.'); return; }
    if (!form.goalId && form.newTitle.trim().length < 2) { setError('Choose a goal, or name a new one.'); return; }
    setBusy(true);
    try {
      const response = await API.post('/mentorships', {
        role: form.role,
        mentorEmail: form.email.trim(),
        ...(form.goalId ? { goalId: form.goalId } : { newGoal: { title: form.newTitle.trim(), endDate: new Date(`${form.endDate}T00:00:00`).toISOString() } })
      });
      notify(response.data.message);
      onSent();
      if (response.data.inviteLink) { setLink(response.data.inviteLink); setBusy(false); } else onClose();
    } catch (sendError) {
      setError(apiError(sendError, 'Could not send the invite.'));
      setBusy(false);
    }
  };

  const label = roleLabel(form.role).toLowerCase();
  if (link) {
    return (
      <Dialog icon="link" title="Send them this link" description="Email isn’t set up yet, so share this invite link yourself. It works for 14 days." onClose={onClose}
        actions={<><button type="button" className="btn btn-text state-layer" onClick={onClose}>Done</button><button type="button" className="btn btn-filled state-layer" onClick={() => navigator.clipboard?.writeText(link).then(() => notify('Invite link copied'))}><Icon name="content_copy" />Copy link</button></>}>
        <p className="code-display"><span className="body-small code-value invite-link">{link}</span></p>
      </Dialog>
    );
  }
  return (
    <Dialog as="form" onSubmit={submit} icon="person_add" title={`Invite your ${label}`} description={`They’ll add the steps to your goal — each with a date — follow your progress and leave reviews. They don’t need a paid membership.`} onClose={onClose} busy={busy}
      actions={<><button type="button" className="btn btn-text state-layer" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="btn btn-filled state-layer" disabled={busy}><Icon name="send" />{busy ? 'Sending…' : 'Send invite'}</button></>}>
      {error && <p className="inline-error" role="alert"><Icon name="error" />{error}</p>}
      <div className="segmented segmented-block" role="radiogroup" aria-label="Who are you inviting?">
        {SUPPORT_ROLES.map(role => (
          <button key={role.value} type="button" role="radio" aria-checked={form.role === role.value} className="state-layer" onClick={() => set('role', role.value)}><Icon name={role.icon} />{role.label}</button>
        ))}
      </div>
      <TextField label={`Your ${label}’s email`} type="email" value={form.email} onChange={event => set('email', event.target.value)} autoComplete="off" placeholder="name@example.com" data-autofocus />
      <TextField as="select" label={`What goal are you working towards with your ${label}?`} value={form.goalId} onChange={event => set('goalId', event.target.value)}>
        <option value="">＋ A new goal</option>
        {goals.map(goal => <option key={goal._id} value={goal._id}>{goal.emoji} {goal.title}</option>)}
      </TextField>
      {!form.goalId && (
        <div className="field-row">
          <TextField label="New goal" value={form.newTitle} onChange={event => set('newTitle', event.target.value)} maxLength={100} placeholder="e.g. Land a product design role" />
          <TextField label="Achieve it by" type="date" value={form.endDate} min={toInput(new Date(Date.now() + 86400000))} onChange={event => set('endDate', event.target.value)} />
        </div>
      )}
    </Dialog>
  );
}

/** Community section: your own mentor, career coach and accountability buddy. */
export default function InviteSupporter() {
  const { notify } = useApp();
  const [items, setItems] = useState(null);
  const [dialog, setDialog] = useState(null);
  const load = useCallback(() => { API.get('/mentorships').then(response => setItems(response.data.asMember)).catch(() => setItems([])); }, []);
  useEffect(() => { load(); }, [load]);

  const cancel = async item => {
    if (!window.confirm(item.status === 'invited' ? 'Cancel this invite?' : `End working with ${item.mentor?.name} on this goal?`)) return;
    try { const response = await API.delete(`/mentorships/${item._id}`); notify(response.data.message); load(); } catch (cancelError) { notify(apiError(cancelError, 'Could not do that.')); }
  };

  return (
    <section className="invite-supporter" aria-labelledby="byo-title">
      <div className="section-head">
        <h2 id="byo-title" className="title-large">Invite your own</h2>
        <Link to="/mentorship" className="see-all">Mentoring &amp; reviews</Link>
      </div>
      <p className="body-medium text-variant">Already have a mentor, career coach or accountability buddy? Invite them by email to work on a shared goal with you.</p>
      <ul className="byo-grid" role="list">
        {SUPPORT_ROLES.map(role => (
          <li key={role.value}>
            <button type="button" className="card byo-card state-layer" onClick={() => setDialog(role.value)}>
              <span className="byo-icon" aria-hidden="true"><Icon name={role.icon} /></span>
              <span className="title-small">Invite your {role.label.toLowerCase()}</span>
              <Icon name="arrow_forward" />
            </button>
          </li>
        ))}
      </ul>
      {items?.length > 0 && (
        <ul className="card list-card byo-list" role="list">
          {items.map(item => (
            <li key={item._id} className="list-item byo-row">
              <Avatar name={item.mentor?.name || item.mentorEmail} src={item.mentor?.avatar} size="sm" />
              <span className="list-item-content">
                <span className="list-item-headline">{item.goal?.emoji} {item.goal?.title}</span>
                <span className="list-item-supporting">{roleLabel(item.supporterRole)} · {item.mentor?.name || item.mentorEmail}{item.status === 'invited' ? ' · invite sent' : ` · ${item.goal?.done || 0}/${item.goal?.steps || 0} steps`}</span>
              </span>
              <span className="session-actions">
                {item.status === 'active' && <Link className="btn btn-filled btn-sm state-layer" to={`/mentorship/${item._id}`}><Icon name="rate_review" />Review</Link>}
                <button type="button" className="btn btn-text btn-sm state-layer" onClick={() => cancel(item)}>{item.status === 'invited' ? 'Cancel' : 'End'}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {dialog && <InviteDialog initialRole={dialog} onClose={() => setDialog(null)} onSent={load} />}
    </section>
  );
}
