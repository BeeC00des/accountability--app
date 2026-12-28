import React, { useCallback, useEffect, useState } from 'react';
import { API } from '../context/AuthContext';
import { Dialog, Icon, Spinner } from './ui';
import { apiError, plural } from '../lib/format';
import { checkDownloadable } from '../lib/vision';

// [label, search words that return the best inspiration photos, icon]
const TOPICS = [
  ['Travel', 'travel', 'flight'], ['Education', 'education', 'school'], ['Fitness', 'fitness', 'fitness_center'], ['Career', 'office work', 'work'],
  ['Wellness', 'yoga spa', 'spa'], ['Home', 'home interior', 'home'], ['Money', 'money savings', 'savings'], ['Style', 'fashion style', 'checkroom'],
  ['Healthy food', 'healthy food', 'restaurant'], ['Nature', 'nature', 'park'], ['Family', 'family', 'family_restroom'], ['Mindset', 'meditation', 'self_improvement']
];
const FIRST_TOPIC = { type: 'search', value: TOPICS[0][1], label: TOPICS[0][0] };

// Results already seen this session (search phrase or board) come back instantly; "New images" always asks again.
const RESULTS = new Map();
const cacheKey = source => `${source.type}|${source.value.toLowerCase()}`;
const remember = (key, value) => { RESULTS.set(key, value); if (RESULTS.size > 40) RESULTS.delete(RESULTS.keys().next().value); };

const toPinterest = pin => ({ ...pin, key: pin.pinUrl, source: 'pinterest', topic: '' });

/**
 * Inspiration gallery: search any keyword or sentence (Unsplash, with Openverse as a fallback) or pick a topic.
 * Every search pulls a fresh random set, so reloading shows new images. Tap to select, then add them in one go.
 */
export default function GalleryDialog({ onClose, onAddMany }) {
  const [active, setActive] = useState(FIRST_TOPIC);
  const [queryText, setQueryText] = useState('');
  const [pins, setPins] = useState([]);
  const [pinterestPins, setPinterestPins] = useState([]); // Pinterest pins that match a search
  const [related, setRelated] = useState([]);
  const [searched, setSearched] = useState('');
  const [provider, setProvider] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Map());
  const [adding, setAdding] = useState(false);
  const [round, setRound] = useState(0);

  const show = useCallback((source, data) => {
    const isSearch = source.type === 'search';
    setPins(data.pins.map(pin => (isSearch ? { ...pin, key: pin.id, source: pin.provider || 'openverse', topic: source.label || source.value } : toPinterest(pin))));
    setPinterestPins(isSearch ? (data.pinterest || []).map(toPinterest) : []);
    setRelated(isSearch ? data.related || [] : []);
    setSearched(isSearch && data.searched && data.searched !== source.value.toLowerCase() ? data.searched : '');
    setProvider(isSearch ? data.provider || 'openverse' : '');
  }, []);

  const load = useCallback(async (source, fresh) => {
    setError('');
    const key = cacheKey(source);
    if (!fresh && RESULTS.has(key)) { show(source, RESULTS.get(key)); setLoading(false); return; }
    setLoading(true);
    setPins([]);
    setPinterestPins([]);
    setRelated([]);
    try {
      const response = source.type === 'search'
        ? await API.get('/vision/search', { params: { q: source.value, ...(fresh ? { fresh: 1 } : {}) } })
        : await API.get('/vision/gallery', { params: { source: source.value } });
      remember(key, response.data);
      show(source, response.data);
    } catch (loadError) {
      setError(apiError(loadError, 'Could not load images. Try again.'));
    } finally {
      setLoading(false);
    }
  }, [show]);
  useEffect(() => { load(active, round > 0 && active.fresh); }, [active, round, load]);

  const search = event => {
    event.preventDefault();
    const value = queryText.trim();
    if (value.length < 2) return;
    setActive({ type: 'search', value, label: value });
    setRound(count => count + 1);
  };
  const choose = source => { setActive(source); setRound(count => count + 1); };
  const searchFor = value => { setQueryText(value); choose({ type: 'search', value, label: value }); };
  const newImages = () => { setActive(current => ({ ...current, fresh: true })); setRound(count => count + 1); };

  // Each picture is checked when it's selected: only pictures that can be downloaded and printed are added.
  const [checks, setChecks] = useState(() => new Map()); // key -> 'checking' | 'ok' | 'failed'
  const setCheck = (key, value) => setChecks(current => new Map(current).set(key, value));
  const check = pin => {
    if (checks.get(pin.key) === 'ok' || checks.get(pin.key) === 'checking') return;
    setCheck(pin.key, 'checking');
    checkDownloadable(pin.imageUrl).then(ok => {
      setCheck(pin.key, ok ? 'ok' : 'failed');
      if (!ok) setSelected(current => { const next = new Map(current); next.delete(pin.key); return next; });
    });
  };

  const toggle = pin => {
    if (checks.get(pin.key) === 'failed') { check(pin); return; } // tap again to retry an unavailable picture
    const selecting = !selected.has(pin.key);
    setSelected(current => {
      const next = new Map(current);
      if (next.has(pin.key)) next.delete(pin.key); else next.set(pin.key, pin);
      return next;
    });
    if (selecting) check(pin);
  };
  const pendingChecks = [...selected.keys()].filter(key => checks.get(key) === 'checking').length;
  const failedCount = [...checks.values()].filter(value => value === 'failed').length;

  const addSelected = async () => {
    setAdding(true);
    const ready = [...selected.values()].filter(pin => checks.get(pin.key) === 'ok');
    const added = await onAddMany(ready.map(pin => {
      if (pin.source === 'unsplash') return { type: 'image', source: 'unsplash', imageUrl: pin.imageUrl, sourceUrl: pin.sourceUrl, downloadLocation: pin.downloadLocation, width: pin.width, height: pin.height, topic: pin.topic };
      if (pin.source === 'pexels') return { type: 'image', source: 'pexels', imageUrl: pin.imageUrl, sourceUrl: pin.sourceUrl, width: pin.width, height: pin.height, topic: pin.topic };
      if (pin.source === 'openverse') return { type: 'image', source: 'openverse', imageUrl: pin.imageUrl, width: pin.width, height: pin.height, topic: pin.topic };
      return { type: 'image', source: 'pinterest', imageUrl: pin.imageUrl, sourceUrl: pin.pinUrl };
    }));
    setAdding(false);
    if (added > 0) onClose();
  };

  const renderGrid = (list, label) => (
    <ul className="gallery-grid" role="list">
      {list.map((pin, index) => {
        const isSelected = selected.has(pin.key);
        const status = checks.get(pin.key);
        return (
          <li key={pin.key}>
            <button type="button" className={`gallery-pin${isSelected ? ' selected' : ''}${status === 'failed' ? ' unavailable' : ''}${status === 'checking' ? ' checking' : ''}`} onClick={() => toggle(pin)} aria-pressed={isSelected} aria-label={pin.title || `${label} image`} title={pin.credit && pin.source !== 'pinterest' ? `Photo by ${pin.credit}` : undefined}>
              <img
                src={pin.thumbUrl}
                alt=""
                loading={index < 8 ? 'eager' : 'lazy'}
                fetchpriority={index < 4 ? 'high' : 'auto'}
                decoding="async"
              />
              <span className="gallery-pin-check" aria-hidden="true"><Icon name={status === 'checking' ? 'progress_activity' : 'check'} /></span>
              {status === 'failed' && <span className="gallery-pin-unavailable"><Icon name="cloud_off" size="18" />Can’t download<small>Tap to retry</small></span>}
            </button>
          </li>
        );
      })}
    </ul>
  );

  const isActive = (type, value) => active.type === type && active.value.toLowerCase() === value.toLowerCase();
  const heading = active.label || active.value;

  return (
    <Dialog
      wide
      icon="photo_library"
      title="Inspiration gallery"
      description="Search any topic, tap the images that feel like your future, then add them to your board."
      onClose={onClose}
      busy={adding}
      actions={<>
        <span className="body-small text-variant gallery-count">
          {pendingChecks ? `Checking ${plural(pendingChecks, 'image')} can be downloaded…`
            : selected.size ? `${plural(selected.size, 'image')} selected · ready to download and print`
            : failedCount ? `${plural(failedCount, 'image')} can’t be downloaded, so ${failedCount === 1 ? 'it' : 'they'} won’t be added`
            : 'Tap images to select'}
        </span>
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={onClose} disabled={adding}>Close</button>
        <button type="button" className="btn btn-filled state-layer" onClick={addSelected} disabled={!selected.size || adding || pendingChecks > 0}><Icon name="add" />{adding ? 'Adding…' : pendingChecks ? 'Checking…' : selected.size ? `Add ${selected.size} to board` : 'Add to board'}</button>
      </>}
    >
      <form className="gallery-search" onSubmit={search} role="search">
        <Icon name="search" />
        <label className="visually-hidden" htmlFor="gallery-search-input">Search images</label>
        <input id="gallery-search-input" className="field-control" value={queryText} onChange={event => setQueryText(event.target.value)} placeholder="Search a topic or describe your goal, like “a lady in an aeroplane”" maxLength={120} enterKeyHint="search" data-autofocus />
        <button type="submit" className="icon-btn filled state-layer" disabled={queryText.trim().length < 2} aria-label="Search"><Icon name="arrow_forward" /></button>
      </form>
      <div className="gallery-layout">
        <nav className="gallery-sources" aria-label="Topics">
          <span className="fieldset-legend">Topics</span>
          <ul role="list" className="gallery-topic-list">
            {TOPICS.map(([label, value, icon]) => (
              <li key={label}>
                <button type="button" className={`gallery-source state-layer${isActive('search', value) ? ' active' : ''}`} aria-pressed={isActive('search', value)} onClick={() => choose({ type: 'search', value, label })}>
                  <Icon name={icon} />
                  <span className="gallery-source-label">{label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <section className="gallery-pins" aria-live="polite" aria-busy={loading}>
          <div className="gallery-pins-head">
            <h3 className="title-medium gallery-heading">{heading}</h3>
            <button type="button" className="btn btn-text state-layer" onClick={newImages} disabled={loading}><Icon name="refresh" />New images</button>
          </div>
          {searched && <p className="body-small text-variant gallery-searched">Showing photos for “{searched}”</p>}
          {related.length > 0 && (
            <div className="chip-set gallery-related" aria-label="Related searches">
              <Icon name="travel_explore" className="text-variant" />
              {related.slice(0, 1).map(text => <button key={text} type="button" className="chip state-layer" onClick={() => searchFor(text)}>{text}</button>)}
            </div>
          )}
          {loading && <Spinner label="Loading images" />}
          {error && <p className="inline-error" role="alert"><Icon name="error" />{error}</p>}
          {!loading && !error && !pins.length && !pinterestPins.length && <p className="body-medium text-variant">No images found. Try another word.</p>}
          {!loading && !error && (pins.length > 0 || pinterestPins.length > 0) && (
            <>
              {pinterestPins.length > 0 && <>
                <h4 className="title-small gallery-subhead"><Icon name="push_pin" />From Pinterest</h4>
                {renderGrid(pinterestPins, 'Pinterest')}
                <h4 className="title-small gallery-subhead"><Icon name="photo_camera" />Photos</h4>
              </>}
              {renderGrid(pins, heading)}
              {active.type === 'search' && pins.length > 0 && (provider === 'unsplash'
                ? <p className="body-small text-variant gallery-credit">Photos from <a href="https://unsplash.com/?utm_source=keeptab&amp;utm_medium=referral" target="_blank" rel="noreferrer">Unsplash</a>. Hover a photo to see its photographer.</p>
                : provider === 'pexels'
                ? <p className="body-small text-variant gallery-credit">Photos provided by <a href="https://www.pexels.com" target="_blank" rel="noreferrer">Pexels</a></p>
                : <p className="body-small text-variant gallery-credit">Openly licensed photos via Openverse</p>)}
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}
