import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { accentHex, useTheme } from '../context/ThemeContext';
import { savePreference } from '../lib/consent';
import { plural } from '../lib/format';
import { COLLAGE_SIZES, LAYOUTS, autoLayout, canvasToBlob, capSize, deviceScreenSize, downloadBlob, isPhoneScreen, corsReady, loadBoardImages, previewUrl, renderComposition, wordColor } from '../lib/vision';
import { Dialog, Icon, Spinner } from './ui';

// v2: no title band and no black wall, so older saved arrangements start fresh.
const STORE_KEY = 'accountable-studio-v2';
const MIN_SIDE = 0.06; // smallest tile, as a share of the board
const DEFAULT_OPTIONS = { corners: 0, background: 'none', layout: 'mosaic', spacing: 0 };
const cleanOptions = value => {
  const next = { ...DEFAULT_OPTIONS, ...value };
  next.background = 'none'; // no background: the wallpaper is only the images
  if (!LAYOUTS.some(layout => layout.value === next.layout)) next.layout = 'mosaic';
  delete next.showTitle;
  return next;
};
const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const readStore = () => { try { return JSON.parse(window.localStorage.getItem(STORE_KEY) || '{}'); } catch { return {}; } };
const writeStore = (boardId, value) => {
  const store = readStore();
  store[boardId] = value;
  // Keep only the 20 most recently edited boards.
  const ids = Object.keys(store).sort((a, b) => (store[b].at || 0) - (store[a].at || 0)).slice(0, 20);
  savePreference(STORE_KEY, JSON.stringify(Object.fromEntries(ids.map(id => [id, store[id]]))));
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
/** Keeps at least half of a tile on the board so nothing gets lost off the edge. */
const fit = rect => {
  const w = clamp(rect.w, MIN_SIDE, 1);
  const h = clamp(rect.h, MIN_SIDE, 1);
  return { ...rect, w, h, x: clamp(rect.x, -w / 2, 1 - w / 2), y: clamp(rect.y, -h / 2, 1 - h / 2) };
};

/** Saved arrangement for the items still on the board; new items get placed from a fresh auto layout. */
const mergeLayout = (saved, items, fresh) => {
  const ids = new Set(items.map(item => item._id));
  const kept = (saved || []).filter(rect => ids.has(rect.id));
  const keptIds = new Set(kept.map(rect => rect.id));
  return [...kept, ...fresh.filter(rect => !keptIds.has(rect.id))];
};

/**
 * Vision board studio: every card on the board laid out as one big wallpaper.
 * Drag to move, drag the corner to resize, and download exactly what you see.
 */
export default function BoardStudio({ board, onClose }) {
  const { notify } = useApp();
  const accent = accentHex(useTheme().accent);
  const saved = useMemo(() => readStore()[board._id] || {}, [board._id]);
  const [sizeValue, setSizeValue] = useState(saved.size || (isPhoneScreen() ? 'phone' : 'laptop'));
  const [dims, setDims] = useState(saved.dims || {}); // custom width × height per size
  const [pending, setPending] = useState(null); // rendered file waiting for a tap to open the share sheet
  const [options, setOptions] = useState(() => cleanOptions(saved.options));
  const [layouts, setLayouts] = useState(saved.layouts || {});
  const [images, setImages] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(1);
  const frameRef = useRef(null);
  const dragRef = useRef(null);
  const base = COLLAGE_SIZES.find(item => item.value === sizeValue);
  const detected = useMemo(() => deviceScreenSize(sizeValue), [sizeValue]);
  const custom = dims[sizeValue];
  const size = useMemo(() => ({ ...base, ...(detected || {}), ...(custom || {}) }), [base, detected, custom]);
  const sizeNote = custom ? 'Custom size' : detected ? `Matched to this ${sizeValue === 'phone' ? 'phone' : 'screen'}` : 'Standard size';
  const items = board.items;
  const byId = useMemo(() => new Map(items.map(item => [item._id, item])), [items]);
  const rects = layouts[sizeValue];
  const arrange = (layoutSeed, opts = options) => autoLayout({ items, size, images, layout: opts.layout, spacing: opts.spacing, seed: layoutSeed });

  const [retrying, setRetrying] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadBoardImages(items).then(loaded => { if (alive) { setImages(loaded); setRetrying(false); } });
    return () => { alive = false; };
  }, [items, attempt]);
  const retryImages = () => { setRetrying(true); setAttempt(count => count + 1); };

  // First open for this size (or new items since last time): start from the auto mosaic.
  useEffect(() => {
    if (!images) return;
    setLayouts(current => {
      const fresh = autoLayout({ items, size, images, layout: options.layout, spacing: options.spacing, seed: 1 });
      const merged = mergeLayout(current[sizeValue], items, fresh);
      const same = current[sizeValue] && merged.length === current[sizeValue].length && merged.every((rect, index) => rect === current[sizeValue][index]);
      return same ? current : { ...current, [sizeValue]: merged };
    });
    // Layout and spacing changes re-arrange through their own controls (changeArrangement).
  }, [images, items, size, sizeValue]);

  // Remember the arrangement on this device.
  useEffect(() => {
    if (!rects) return undefined;
    const timer = setTimeout(() => writeStore(board._id, { at: Date.now(), size: sizeValue, options, layouts, dims }), 400);
    return () => clearTimeout(timer);
  }, [board._id, sizeValue, options, layouts, rects, dims]);

  // A finished image is only offered while nothing about the design has changed.
  useEffect(() => { setPending(null); }, [sizeValue, options, layouts, dims]);

  const setRects = useCallback(update => setLayouts(current => ({ ...current, [sizeValue]: update(current[sizeValue] || []) })), [sizeValue]);
  const updateRect = (id, change) => setRects(list => list.map(rect => (rect.id === id ? fit({ ...rect, ...change(rect) }) : rect)));
  const toFront = id => setRects(list => [...list.filter(rect => rect.id !== id), list.find(rect => rect.id === id)]);
  const toBack = id => setRects(list => [list.find(rect => rect.id === id), ...list.filter(rect => rect.id !== id)]);

  const autoArrange = () => {
    const next = seed + 1;
    setSeed(next);
    setLayouts(current => ({ ...current, [sizeValue]: arrange(next) }));
    setSelected(null);
  };
  /** Layout and spacing re-arrange every card from scratch (drags still fine-tune afterwards). */
  const changeArrangement = change => {
    const next = { ...options, ...change };
    setOptions(next);
    if (images) setLayouts(current => ({ ...current, [sizeValue]: arrange(seed, next) }));
    setSelected(null);
  };

  /* ---------- Pointer drag (move or resize) ---------- */
  const startDrag = (event, id, mode) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = frameRef.current.getBoundingClientRect();
    const rect = rects.find(item => item.id === id);
    dragRef.current = { id, mode, startX: event.clientX, startY: event.clientY, rect, frameW: frame.width, frameH: frame.height };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setSelected(id);
    if (mode === 'move') toFront(id);
  };
  const onDrag = event => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (event.clientX - drag.startX) / drag.frameW;
    const dy = (event.clientY - drag.startY) / drag.frameH;
    if (drag.mode === 'move') updateRect(drag.id, () => ({ x: drag.rect.x + dx, y: drag.rect.y + dy }));
    else updateRect(drag.id, () => ({ w: Math.max(MIN_SIDE, drag.rect.w + dx), h: Math.max(MIN_SIDE, drag.rect.h + dy) }));
  };
  const endDrag = () => { dragRef.current = null; };

  /* ---------- Keyboard: arrows move, +/- resize ---------- */
  const onTileKey = (event, id) => {
    const step = event.shiftKey ? 0.05 : 0.01;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      updateRect(id, rect => ({ x: rect.x + dx, y: rect.y + dy }));
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      const factor = event.key === '-' ? 0.95 : 1.05;
      updateRect(id, rect => ({ w: rect.w * factor, h: rect.h * factor, x: rect.x - (rect.w * (factor - 1)) / 2, y: rect.y - (rect.h * (factor - 1)) / 2 }));
    }
  };

  const filename = `vision-board-${board.year}-${size.value}-${size.width}x${size.height}.png`;
  const render = async () => canvasToBlob(await renderComposition({ board, size, images, rects, accent, options }));

  const download = async () => {
    setBusy(true);
    try {
      downloadBlob(await render(), filename);
      notify(`Saved ${filename}.`);
    } catch {
      notify('Could not create the image. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const wallpaperTip = () => {
    if (!isPhoneScreen()) return 'Saved. Right-click the image (or open it in Settings → Wallpaper) and choose “Set as desktop background”.';
    return isIos()
      ? 'Tap “Save Image”, then open it in Photos → Share → Use as Wallpaper.'
      : 'Pick “Set as wallpaper” (or Photos/Gallery → Set as) in the menu.';
  };

  /** Opens the device's share sheet with the image, where phones offer "Set as wallpaper". */
  const share = async file => {
    try {
      await navigator.share({ files: [file], title: 'Vision board wallpaper' });
      setPending(null);
    } catch (error) {
      if (error?.name === 'AbortError') { setPending(null); return; }
      if (error?.name === 'NotAllowedError') { setPending(file); return; } // creating took too long: ask for one more tap
      downloadBlob(file, file.name);
      setPending(null);
      notify(`Saved ${file.name}. ${wallpaperTip()}`);
    }
  };

  const setAsWallpaper = async () => {
    if (pending) { share(pending); return; }
    setBusy(true);
    try {
      const blob = await render();
      const file = new File([blob], filename, { type: 'image/png' });
      if (isPhoneScreen() && navigator.canShare?.({ files: [file] })) {
        notify(wallpaperTip());
        await share(file);
      } else {
        downloadBlob(blob, filename);
        notify(wallpaperTip());
      }
    } catch {
      notify('Could not create the image. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const setDim = (key, value) => {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number) || number <= 0) return;
    const next = capSize(key === 'width' ? number : size.width, key === 'height' ? number : size.height);
    setDims(current => ({ ...current, [sizeValue]: next }));
  };
  const resetDims = () => setDims(current => { const next = { ...current }; delete next[sizeValue]; return next; });

  const missing = images ? items.filter(item => item.type === 'image' && !images.has(item._id)).length : 0;

  return (
    <Dialog
      wide="xl"
      icon="dashboard_customize"
      title="Your vision board"
      description="Pick a layout, then drag images to move them and drag the corner to resize. What you see here is what downloads."
      onClose={onClose}
      busy={busy}
      actions={<>
        {missing > 0 && (
          <span className="body-small text-error studio-missing">
            {retrying ? 'Trying again…' : <>{plural(missing, 'image')} couldn’t be prepared for download. <button type="button" className="link-button" onClick={retryImages}>Try again</button></>}
          </span>
        )}
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className="btn btn-outlined state-layer" onClick={download} disabled={!rects || !images || busy}><Icon name="download" />Download</button>
        <button type="button" className="btn btn-filled state-layer" onClick={setAsWallpaper} disabled={!rects || !images || busy}><Icon name="wallpaper" />{busy ? 'Creating…' : pending ? 'Tap to set wallpaper' : 'Set as wallpaper'}</button>
      </>}
    >
      <div className="studio-layout">
        <div className={`studio-stage is-${size.value}`} onPointerDown={() => setSelected(null)}>
          {!rects ? <Spinner label="Arranging your board" /> : (
            <div
              ref={frameRef}
              className="studio-frame is-clear"
              style={{ aspectRatio: `${size.width} / ${size.height}`, '--corners': options.corners }}
              onPointerMove={onDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {rects.map((rect, index) => {
                const item = byId.get(rect.id);
                if (!item) return null;
                const isSelected = selected === rect.id;
                const color = item.type === 'text' ? wordColor(item.color) : null;
                return (
                  <div
                    key={rect.id}
                    className={`studio-tile${isSelected ? ' selected' : ''}${item.type === 'text' ? ' is-words' : ''}`}
                    style={{
                      left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%`, zIndex: index + 1,
                      ...(color ? { background: color.bg, color: color.fg, fontSize: `calc(min(${rect.w * 100}cqw, ${rect.h * 100}cqh) * 0.13)` } : null)
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.type === 'text' ? item.text : item.caption || `Image ${index + 1}`}. Arrow keys move, plus and minus resize.`}
                    aria-pressed={isSelected}
                    onPointerDown={event => startDrag(event, rect.id, 'move')}
                    onFocus={() => setSelected(rect.id)}
                    onKeyDown={event => onTileKey(event, rect.id)}
                  >
                    {item.type === 'text' ? <span>{item.text}</span> : <img src={previewUrl(item.imageUrl)} alt="" draggable="false" decoding="async" {...(corsReady(item.imageUrl) ? { crossOrigin: 'anonymous' } : {})} />}
                    {isSelected && <span className="studio-handle" onPointerDown={event => startDrag(event, rect.id, 'resize')} aria-hidden="true" />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="studio-controls">
          <div className="download-group" role="radiogroup" aria-label="Wallpaper size">
            <span className="fieldset-legend">Size</span>
            <div className="collage-sizes">
              {COLLAGE_SIZES.map(item => (
                <button key={item.value} type="button" role="radio" aria-checked={sizeValue === item.value} className={`format-option state-layer${sizeValue === item.value ? ' selected' : ''}`} onClick={() => { setSizeValue(item.value); setSelected(null); }}>
                  <Icon name={item.icon} />
                  <span className="list-item-content">
                    <span className="title-small">{item.label}</span>
                    <span className="body-small text-variant">{item.value === sizeValue ? `${size.width} × ${size.height}` : (deviceScreenSize(item.value) ? 'This device' : item.detail)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="download-group">
            <span className="fieldset-legend">Width × height (pixels)</span>
            <div className="studio-size">
              <input className="field-control" type="number" inputMode="numeric" min="320" max="4096" aria-label="Width in pixels" key={`w-${sizeValue}-${size.width}`} defaultValue={size.width} onBlur={event => setDim('width', event.target.value)} onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()} />
              <span className="studio-size-x" aria-hidden="true">×</span>
              <input className="field-control" type="number" inputMode="numeric" min="320" max="4096" aria-label="Height in pixels" key={`h-${sizeValue}-${size.height}`} defaultValue={size.height} onBlur={event => setDim('height', event.target.value)} onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()} />
            </div>
            <span className="body-small text-variant">{sizeNote}{custom && <> · <button type="button" className="link-button" onClick={resetDims}>{detected ? 'Fit this device' : 'Reset'}</button></>}</span>
          </div>

          <div className="download-group" role="radiogroup" aria-label="Layout">
            <span className="fieldset-legend">Layout</span>
            <div className="studio-layouts">
              {LAYOUTS.map(layout => (
                <button key={layout.value} type="button" role="radio" aria-checked={options.layout === layout.value} className={`format-option state-layer${options.layout === layout.value ? ' selected' : ''}`} onClick={() => changeArrangement({ layout: layout.value })} disabled={!images}>
                  <Icon name={layout.icon} />
                  <span className="title-small">{layout.label}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="collage-slider">
            <span className="collage-slider-head"><span className="title-small">Spacing</span><span className="body-small text-variant">{options.spacing ? `${Math.round(options.spacing * 100)}%` : 'None'}</span></span>
            <input type="range" min="0" max="1" step="0.05" value={options.spacing} onChange={event => changeArrangement({ spacing: Number(event.target.value) })} disabled={!images} />
          </label>

          <label className="collage-slider">
            <span className="collage-slider-head"><span className="title-small">Rounded corners</span><span className="body-small text-variant">{options.corners ? `${Math.round(options.corners * 100)}%` : 'Square'}</span></span>
            <input type="range" min="0" max="1" step="0.05" value={options.corners} onChange={event => setOptions(current => ({ ...current, corners: Number(event.target.value) }))} />
          </label>

          {selected && rects?.some(rect => rect.id === selected) && (
            <div className="studio-selection" aria-label="Selected card">
              <span className="fieldset-legend">Selected card</span>
              <div className="studio-selection-actions">
                <button type="button" className="btn btn-outlined state-layer" onClick={() => toFront(selected)}><Icon name="flip_to_front" />Bring forward</button>
                <button type="button" className="btn btn-outlined state-layer" onClick={() => toBack(selected)}><Icon name="flip_to_back" />Send back</button>
              </div>
            </div>
          )}

          <button type="button" className="btn btn-tonal state-layer studio-arrange" onClick={autoArrange} disabled={!images}><Icon name="shuffle" />Shuffle</button>
          <p className="body-small text-variant">Your arrangement is remembered on this device.</p>
        </div>
      </div>
    </Dialog>
  );
}
