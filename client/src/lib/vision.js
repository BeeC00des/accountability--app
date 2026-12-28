import { API } from '../context/AuthContext';

/* ---------- Periods ---------- */
export const PERIODS = [
  { value: 'year', short: 'Full year', label: 'Full year', months: [0, 11] },
  { value: 'h1', short: 'H1', label: 'First half', months: [0, 5] },
  { value: 'h2', short: 'H2', label: 'Second half', months: [6, 11] },
  { value: 'q1', short: 'Q1', label: 'Quarter 1', months: [0, 2] },
  { value: 'q2', short: 'Q2', label: 'Quarter 2', months: [3, 5] },
  { value: 'q3', short: 'Q3', label: 'Quarter 3', months: [6, 8] },
  { value: 'q4', short: 'Q4', label: 'Quarter 4', months: [9, 11] },
  { value: 'q1-q3', short: 'Q1–Q3', label: 'Three quarters', months: [0, 8] },
  { value: 'q2-q4', short: 'Q2–Q4', label: 'Three quarters', months: [3, 11] }
];
export const PERIOD_GROUPS = [
  { label: 'Year', values: ['year'] },
  { label: 'Half year', values: ['h1', 'h2'] },
  { label: 'Quarter', values: ['q1', 'q2', 'q3', 'q4'] }
];
export const periodOf = value => PERIODS.find(period => period.value === value) || PERIODS[0];

const monthName = (year, month) => new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(year, month, 1));
export const rangeLabel = (year, value) => {
  const { months: [from, to] } = periodOf(value);
  return from === 0 && to === 11 ? `January – December ${year}` : `${monthName(year, from)} – ${monthName(year, to)} ${year}`;
};
export const defaultTitle = (year, value) => (value === 'year' ? `My ${year} vision` : `${periodOf(value).short} ${year} vision`);

/* ---------- Themes & words colors (shared by the board UI and the export) ---------- */
// 'lime' is the stored value for the board theme that follows the dashboard theme colour (kept for existing boards).
export const THEMES = [
  { value: 'lime', label: 'Theme color', swatch: 'linear-gradient(160deg, color-mix(in srgb, var(--lime) 62%, #ffffff), color-mix(in srgb, var(--lime) 14%, #ffffff))' },
  { value: 'midnight', label: 'Black', swatch: '#000000' }
];
// Vision boards use only the dashboard theme colour and black. Retired colours (cream boards; sun/blush/sky words) fall back to the theme colour.
export const WORD_COLORS = [
  { value: 'lime', label: 'Theme color', bg: 'var(--lime)', fg: 'var(--on-lime)' },
  { value: 'ink', label: 'Black', bg: '#000000', fg: '#ffffff' }
];
export const wordColor = value => WORD_COLORS.find(color => color.value === value) || WORD_COLORS[0];
const isHex = value => /^#[0-9a-f]{6}$/i.test(value || '');
const onHex = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#111111' : '#ffffff'; };
/** Canvas version of wordColor: resolves the theme colour to real hex values. */
const wordPaint = (value, accent) => { const color = wordColor(value); return color.value === 'lime' ? { bg: accent, fg: onHex(accent) } : color; };

/* ---------- Export formats ---------- */
export const FORMATS = [
  { value: 'print-a4', group: 'Print', label: 'A4 print', detail: '210 × 297 mm · 300 dpi', icon: 'print', width: 2480, height: 3508, print: { size: 'A4' } },
  { value: 'print-letter', group: 'Print', label: 'US Letter print', detail: '8.5 × 11 in · 300 dpi', icon: 'print', width: 2550, height: 3300, print: { size: 'letter' } },
  { value: 'desktop', group: 'Wallpaper', label: 'Desktop wallpaper', detail: '3840 × 2160 · 4K', icon: 'desktop_windows', width: 3840, height: 2160 },
  { value: 'phone', group: 'Wallpaper', label: 'Phone wallpaper', detail: '1290 × 2796 · iPhone', icon: 'smartphone', width: 1290, height: 2796, lockScreen: true },
  { value: 'tablet', group: 'Wallpaper', label: 'Tablet wallpaper', detail: '2048 × 2732 · iPad', icon: 'tablet_mac', width: 2048, height: 2732 }
];

/* ---------- Image helpers ---------- */

/** Resizes an uploaded photo so it fits the API limit while staying sharp enough to print. */
export const resizeUpload = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    const attempt = (maxSide, quality) => {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height };
    };
    let result = attempt(1400, 0.82);
    if (result.dataUrl.length > 680 * 1024) result = attempt(1100, 0.72);
    if (result.dataUrl.length > 680 * 1024) result = attempt(900, 0.65);
    URL.revokeObjectURL(url);
    resolve(result);
  };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
  image.src = url;
});

/** Loads an image; `cors` asks the host for permission to draw it into a downloadable canvas. */
const loadImage = (src, { cors = false, timeout = 25000 } = {}) => new Promise((resolve, reject) => {
  const image = new Image();
  if (cors) image.crossOrigin = 'anonymous';
  const timer = setTimeout(() => { image.src = ''; reject(new Error('timeout')); }, timeout);
  image.onload = () => { clearTimeout(timer); resolve(image); };
  image.onerror = error => { clearTimeout(timer); reject(error); };
  image.src = src;
});

// Unsplash, Pexels and Openverse allow downloads straight from the browser (CORS), so they skip our server.
const CORS_HOSTS = /^https:\/\/(?:images\.unsplash\.com|images\.pexels\.com|api\.openverse\.org)\//;
export const corsReady = url => typeof url === 'string' && CORS_HOSTS.test(url);
/** On-screen tiles use Openverse's smaller copy (about half the bytes); exports still use the full one. */
export const previewUrl = url => {
  if (typeof url !== 'string') return url;
  if (url.startsWith('https://api.openverse.org/')) return url.replace(/\?full_size=true$/i, '');
  if (url.startsWith('https://images.pexels.com/')) return url.replace(/([?&]w=)\d+/, '$1800'); // studio tiles: 800px is plenty on screen
  if (url.startsWith('https://images.unsplash.com/')) return url.replace(/([?&]w=)\d+/, '$1800');
  return url;
};

const IMAGE_CACHE = new Map(); // imageUrl -> Promise<HTMLImageElement>, so reopening the studio loads nothing twice
/** Pinterest images have no CORS headers, so they go through our authenticated proxy for canvas export. */
const loadItemImage = item => {
  if (!IMAGE_CACHE.has(item.imageUrl)) {
    const promise = fetchItemImage(item);
    promise.catch(() => IMAGE_CACHE.delete(item.imageUrl)); // failures may succeed next time
    IMAGE_CACHE.set(item.imageUrl, promise);
  }
  return IMAGE_CACHE.get(item.imageUrl);
};
/** Copies of the same picture to try, best first: full size, then a smaller one that is lighter to fetch. */
const variants = url => {
  if (url.startsWith('https://api.openverse.org/')) return [url, url.replace(/\?full_size=true$/i, '')];
  if (url.startsWith('https://images.unsplash.com/') || url.startsWith('https://images.pexels.com/')) return [url, url.replace(/([?&]w=)\d+/, '$11080')];
  if (url.startsWith('https://i.pinimg.com/')) return [url, url.replace(/\/(?:\d+x(?:\d+)?|originals)\//, '/474x/')];
  return [url];
};

const viaProxy = async url => {
  const response = await API.get('/vision/proxy', { params: { url }, responseType: 'blob', timeout: 30000 });
  const image = await loadImage(URL.createObjectURL(response.data)); // object URL kept: the image is reused from the cache
  return image;
};

/**
 * Every way to get a printable copy, tried in order until one works: straight from the photo site
 * (when it allows it), then through our server, then the smaller copy the same two ways.
 */
const fetchItemImage = async item => {
  if (item.imageUrl.startsWith('data:')) return loadImage(item.imageUrl);
  const attempts = [];
  variants(item.imageUrl).forEach(url => {
    if (corsReady(url)) attempts.push(() => loadImage(url, { cors: true }));
    attempts.push(() => viaProxy(url));
  });
  let lastError;
  for (const attempt of attempts) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const image = await attempt();
      await image.decode?.().catch(() => {});
      return image;
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error('unavailable');
};

/**
 * Can this picture go into a downloadable or printable board? Fetches it the same way the export does,
 * so a picture that passes here is already loaded and ready when the board is downloaded.
 */
export const checkDownloadable = imageUrl => (typeof imageUrl === 'string' && imageUrl.startsWith('data:')
  ? Promise.resolve(true)
  : loadItemImage({ imageUrl }).then(() => true, () => false));

/* ---------- Collage renderer ---------- */
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Segoe UI", sans-serif';

/** Mixes `hex` with `target` (weight = share of `hex`), for canvas colours that follow the theme. */
const mixHex = (hex, target, weight) => {
  const rgb = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16));
  const [a, b] = [rgb(hex), rgb(target)];
  return `#${a.map((value, index) => Math.round(value * weight + b[index] * (1 - weight)).toString(16).padStart(2, '0')).join('')}`;
};

const THEME_PAINT = {
  lime: { text: '#111111', sub: 'rgba(17,17,17,.62)', paint: (ctx, w, h, accent) => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, mixHex(accent, '#ffffff', 0.6)); g.addColorStop(0.55, mixHex(accent, '#ffffff', 0.3)); g.addColorStop(1, mixHex(accent, '#ffffff', 0.07)); return g; } },
  midnight: { text: '#f5f5f7', sub: 'rgba(245,245,247,.62)', paint: () => '#000000' }
};

const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const wrapLines = (ctx, text, maxWidth) => {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach(word => {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
  });
  if (line) lines.push(line);
  return lines;
};

/** Picks a column count whose cells best match the target tile shape while leaving few empty cells. */
const chooseGrid = (count, width, height, gap, target) => {
  let best = { cols: 1, rows: count, score: Infinity };
  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = (height - gap * (rows - 1)) / rows;
    const score = Math.abs(Math.log((cellW / cellH) / target)) + (cols * rows - count) * 0.18;
    if (score < best.score) best = { cols, rows, cellW, cellH, score };
  }
  return best;
};

/**
 * Draws the board as a collage on a canvas.
 * `scale` < 1 renders a quick preview with the identical layout.
 */
export async function renderBoard({ board, format, scale = 1, images, accent = '#d8f36a' }) {
  const width = Math.round(format.width * scale);
  const height = Math.round(format.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const theme = THEME_PAINT[board.theme] || THEME_PAINT.lime;
  const unit = Math.min(width, height);
  const pad = unit * 0.06;
  const gap = unit * 0.018;
  const radius = unit * 0.022;

  if (document.fonts?.ready) await document.fonts.ready;

  if (!isHex(accent)) accent = '#d8f36a';
  ctx.fillStyle = theme.paint(ctx, width, height, accent);
  ctx.fillRect(0, 0, width, height);

  // Header (title + period). On phone wallpapers it sits at the bottom, clear of the lock-screen clock.
  const titleSize = unit * (format.width > format.height ? 0.06 : 0.07);
  const subSize = titleSize * 0.42;
  const headerH = titleSize * 1.15 + subSize * 1.9;
  const title = board.title || defaultTitle(board.year, board.period);
  const drawHeader = top => {
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = `700 ${titleSize}px ${FONT}`;
    ctx.fillText(title, pad, top, width - pad * 2);
    ctx.fillStyle = theme.sub;
    ctx.font = `italic 300 ${subSize}px ${FONT}`;
    ctx.fillText(rangeLabel(board.year, board.period), pad, top + titleSize * 1.2, width - pad * 2);
  };

  let gridTop;
  let gridBottom;
  if (format.lockScreen) {
    gridTop = height * 0.27;
    gridBottom = height - pad - headerH - gap * 2;
    drawHeader(height - pad - headerH);
  } else {
    drawHeader(pad);
    gridTop = pad + headerH + gap * 1.5;
    gridBottom = height - pad;
  }

  const items = board.items;
  if (!items.length) return canvas;
  const gridW = width - pad * 2;
  const gridH = gridBottom - gridTop;
  const grid = chooseGrid(items.length, gridW, gridH, gap, format.width > format.height ? 1.05 : 0.8);

  items.forEach((item, index) => {
    const row = Math.floor(index / grid.cols);
    const col = index % grid.cols;
    const inRow = row === grid.rows - 1 ? items.length - row * grid.cols : grid.cols;
    const offset = ((grid.cols - inRow) * (grid.cellW + gap)) / 2; // center a partial last row
    const x = pad + offset + col * (grid.cellW + gap);
    const y = gridTop + row * (grid.cellH + gap);
    const w = grid.cellW;
    const h = grid.cellH;

    ctx.save();
    roundRect(ctx, x, y, w, h, radius);
    ctx.clip();

    if (item.type === 'text') {
      const color = wordPaint(item.color, accent);
      ctx.fillStyle = color.bg;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = Math.min(w, h) * 0.16;
      let lines;
      do {
        ctx.font = `700 ${size}px ${FONT}`;
        lines = wrapLines(ctx, item.text, w * 0.82);
        size *= 0.9;
      } while ((lines.length * size * 1.25 > h * 0.8 || lines.some(line => ctx.measureText(line).width > w * 0.86)) && size > 6);
      const lineH = size / 0.9 * 1.2;
      lines.forEach((line, lineIndex) => ctx.fillText(line, x + w / 2, y + h / 2 + (lineIndex - (lines.length - 1) / 2) * lineH));
    } else {
      const image = images.get(item._id);
      if (image) {
        const ratio = Math.max(w / image.naturalWidth, h / image.naturalHeight);
        const drawW = image.naturalWidth * ratio;
        const drawH = image.naturalHeight * ratio;
        ctx.drawImage(image, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
      } else {
        ctx.fillStyle = 'rgba(120,120,128,.18)';
        ctx.fillRect(x, y, w, h);
      }
      if (item.caption) {
        const capSize = Math.max(8, Math.min(w, h) * 0.075);
        const shade = ctx.createLinearGradient(0, y + h - capSize * 3.2, 0, y + h);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(0,0,0,.55)');
        ctx.fillStyle = shade;
        ctx.fillRect(x, y + h - capSize * 3.2, w, capSize * 3.2);
        ctx.fillStyle = '#ffffff';
        ctx.font = `600 ${capSize}px ${FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(item.caption, x + capSize * 0.8, y + h - capSize * 0.7, w - capSize * 1.6);
      }
    }
    ctx.restore();
  });
  return canvas;
}

/** Loads every image once (shared by preview and full-size render). Missing images render as placeholders. */
export async function loadBoardImages(items) {
  const images = new Map();
  await Promise.all(items.filter(item => item.type === 'image').map(async item => {
    try { images.set(item._id, await loadItemImage(item)); } catch { /* placeholder tile */ }
  }));
  return images;
}

export const canvasToBlob = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Prints the rendered board edge-to-edge on the chosen paper size via a hidden iframe. */
export const printBlob = (blob, paper) => new Promise(resolve => {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html><head><title>Vision board</title><style>@page{size:${paper} portrait;margin:0}html,body{margin:0;height:100%}img{display:block;width:100%;height:100%;object-fit:contain}</style></head><body><img src="${url}" alt=""></body></html>`);
  doc.close();
  const image = doc.querySelector('img');
  const go = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); resolve(); }, 1500);
  };
  if (image.complete) go(); else image.onload = go;
});

/* ---------- Vision board studio (phone / laptop wallpaper) ---------- */
export const COLLAGE_SIZES = [
  { value: 'phone', label: 'Phone', detail: '1290 × 2796', icon: 'smartphone', width: 1290, height: 2796, lockScreen: true },
  { value: 'laptop', label: 'Laptop', detail: '2880 × 1800', icon: 'laptop_mac', width: 2880, height: 1800 }
];

const MAX_SIDE = 4096; // keeps the canvas inside mobile browser memory limits
/** True on phones (and small tablets), judged by the screen's short side in CSS pixels. */
export const isPhoneScreen = () => typeof window !== 'undefined' && Math.min(window.screen.width, window.screen.height) < 600;
/** Fits width × height inside MAX_SIDE, keeping the shape. */
export const capSize = (width, height) => {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return { width: Math.max(320, Math.round(width * scale)), height: Math.max(320, Math.round(height * scale)) };
};
/**
 * The real pixel size of this device's screen for a phone (portrait) or laptop (landscape)
 * wallpaper, or null when this device is the other kind.
 */
export const deviceScreenSize = kind => {
  if (typeof window === 'undefined' || !window.screen) return null;
  const dpr = window.devicePixelRatio || 1;
  const short = Math.round(Math.min(window.screen.width, window.screen.height) * dpr);
  const long = Math.round(Math.max(window.screen.width, window.screen.height) * dpr);
  if (kind === 'phone' && isPhoneScreen()) return capSize(short, long);
  if (kind === 'laptop' && !isPhoneScreen()) return capSize(long, short);
  return null;
};

/** Small seeded random generator, so "Shuffle" gives a new order each press. */
const seeded = seed => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const LAYOUTS = [
  { value: 'mosaic', label: 'Mosaic', icon: 'dashboard' },
  { value: 'grid', label: 'Grid', icon: 'grid_view' },
  { value: 'rows', label: 'Rows', icon: 'view_agenda' },
  { value: 'spotlight', label: 'Spotlight', icon: 'view_quilt' }
];

/** Height ÷ width of a card, from the loaded image, the saved size, or a sensible default. */
const ratioOf = (item, images) => {
  const image = item.type === 'image' && images?.get(item._id);
  if (image) return Math.min(2.2, Math.max(0.5, image.naturalHeight / image.naturalWidth));
  if (item.type === 'image' && item.width && item.height) return Math.min(2.2, Math.max(0.5, item.height / item.width));
  return item.type === 'text' ? 0.8 : 1.25;
};

/** Even grid filling the area; a short last row stretches so there are no empty cells. */
const gridRects = (list, area, gap) => {
  const n = list.length;
  if (!n) return [];
  let best = { cols: 1, score: Infinity };
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols);
    const cellW = (area.w - gap * (cols - 1)) / cols;
    const cellH = (area.h - gap * (rows - 1)) / rows;
    const score = Math.abs(Math.log(cellH / cellW)) + (cols * rows - n) * 0.25;
    if (score < best.score) best = { cols, score };
  }
  const rows = Math.ceil(n / best.cols);
  const cellH = (area.h - gap * (rows - 1)) / rows;
  const out = [];
  for (let row = 0; row < rows; row += 1) {
    const inRow = list.slice(row * best.cols, (row + 1) * best.cols);
    const cellW = (area.w - gap * (inRow.length - 1)) / inRow.length;
    inRow.forEach((entry, col) => out.push({ entry, x: area.x + col * (cellW + gap), y: area.y + row * (cellH + gap), w: cellW, h: cellH }));
  }
  return out;
};

/** Masonry: each card goes into the shortest column, then every column stretches to the full height. */
const mosaicRects = (list, area, gap) => {
  const cols = Math.max(1, Math.min(list.length, Math.round(Math.sqrt(list.length * (area.w / area.h) * 0.8))));
  const stacks = Array.from({ length: cols }, () => ({ items: [], total: 0 }));
  list.forEach(entry => {
    const target = stacks.reduce((low, stack) => (stack.total < low.total ? stack : low), stacks[0]);
    target.items.push(entry);
    target.total += entry.ratio;
  });
  const filled = stacks.filter(stack => stack.items.length);
  const colW = (area.w - gap * (filled.length - 1)) / filled.length;
  const out = [];
  filled.forEach((stack, col) => {
    const free = area.h - gap * (stack.items.length - 1);
    let y = area.y;
    stack.items.forEach(entry => {
      const h = (entry.ratio / stack.total) * free;
      out.push({ entry, x: area.x + col * (colW + gap), y, w: colW, h });
      y += h + gap;
    });
  });
  return out;
};

/** Justified rows: equal-height rows, each card as wide as its shape needs, every row spanning the width. */
const rowRects = (list, area, gap) => {
  const rows = Math.max(1, Math.min(list.length, Math.round(Math.sqrt(list.length * (area.h / area.w) * 1.2))));
  const per = Math.ceil(list.length / rows);
  const groups = Array.from({ length: rows }, (_, row) => list.slice(row * per, (row + 1) * per)).filter(group => group.length);
  const rowH = (area.h - gap * (groups.length - 1)) / groups.length;
  const out = [];
  groups.forEach((group, row) => {
    const total = group.reduce((sum, entry) => sum + 1 / entry.ratio, 0);
    const free = area.w - gap * (group.length - 1);
    let x = area.x;
    group.forEach(entry => {
      const w = ((1 / entry.ratio) / total) * free;
      out.push({ entry, x, y: area.y + row * (rowH + gap), w, h: rowH });
      x += w + gap;
    });
  });
  return out;
};

/** One large hero card, the rest in a grid beside it (laptop) or below it (phone). */
const spotlightRects = (list, area, gap) => {
  if (list.length < 2) return gridRects(list, area, gap);
  const [hero, ...rest] = list;
  const wide = area.w >= area.h;
  const share = rest.length > 6 ? 0.5 : 0.6;
  if (wide) {
    const heroW = (area.w - gap) * share;
    return [{ entry: hero, x: area.x, y: area.y, w: heroW, h: area.h }, ...gridRects(rest, { x: area.x + heroW + gap, y: area.y, w: area.w - heroW - gap, h: area.h }, gap)];
  }
  const heroH = (area.h - gap) * share;
  return [{ entry: hero, x: area.x, y: area.y, w: area.w, h: heroH }, ...gridRects(rest, { x: area.x, y: area.y + heroH + gap, w: area.w, h: area.h - heroH - gap }, gap)];
};

const LAYOUT_FNS = { mosaic: mosaicRects, grid: gridRects, rows: rowRects, spotlight: spotlightRects };

/**
 * Starting arrangement for the vision board studio. Returns rects as fractions of the board
 * (x, y, w, h in 0–1) so the same layout works at preview and full size.
 * spacing 0–1: 0 is edge to edge (no background shows); 1 is a wide gap around every card.
 */
export function autoLayout({ items, size, images, layout = 'mosaic', spacing = 0, seed = 1 }) {
  const { width, height } = size;
  if (!items.length) return [];
  const gap = Math.min(width, height) * 0.03 * spacing;
  const random = seeded(seed);
  // Seed 1 keeps the board's own order; Shuffle mixes it up.
  const ordered = seed === 1 ? items : items.map(item => ({ item, sort: random() })).sort((a, b) => a.sort - b.sort).map(entry => entry.item);
  const list = ordered.map(item => ({ item, ratio: ratioOf(item, images) }));
  const area = { x: gap, y: gap, w: width - gap * 2, h: height - gap * 2 };
  return (LAYOUT_FNS[layout] || mosaicRects)(list, area, gap)
    .map(({ entry, x, y, w, h }) => ({ id: entry.item._id, x: x / width, y: y / height, w: w / width, h: h / height }));
}

/**
 * Draws the board exactly as arranged in the studio: background, title, then each tile in
 * `rects` order (later = on top). options: { corners 0–1, background 'none' | 'theme' }
 */
export async function renderComposition({ board, size, images, rects, accent = '#d8f36a', scale = 1, options = {} }) {
  const { corners = 0, background = 'none' } = options;
  if (!isHex(accent)) accent = '#d8f36a';
  const width = Math.round(size.width * scale);
  const height = Math.round(size.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const themed = background === 'theme'; // otherwise no fill: only the cards, on a transparent image
  if (themed) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, width, height);
  }
  if (document.fonts?.ready) await document.fonts.ready;

  const radius = Math.min(width, height) * 0.05 * corners;
  const byId = new Map(board.items.map(item => [item._id, item]));
  rects.forEach(rect => {
    const item = byId.get(rect.id);
    if (!item) return;
    drawTile(ctx, item, images, accent, rect.x * width, rect.y * height, rect.w * width, rect.h * height, radius, !themed);
  });
  return canvas;
}

function drawTile(ctx, item, images, accent, x, y, w, h, radius, dark) {
  ctx.save();
  roundRect(ctx, x, y, w, h, Math.min(radius, w / 2, h / 2));
  ctx.clip();
  if (item.type === 'text') {
    const color = wordPaint(item.color, accent);
    // A theme-coloured card on a theme-coloured wall would vanish, so it flips to black there.
    const bg = !dark && color.bg === accent ? '#000000' : color.bg;
    const fg = !dark && color.bg === accent ? '#ffffff' : color.fg;
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fontSize = Math.min(w, h) * 0.16;
    let lines;
    do {
      ctx.font = `700 ${fontSize}px ${FONT}`;
      lines = wrapLines(ctx, item.text, w * 0.82);
      fontSize *= 0.9;
    } while ((lines.length * fontSize * 1.25 > h * 0.8 || lines.some(line => ctx.measureText(line).width > w * 0.86)) && fontSize > 6);
    const lineH = (fontSize / 0.9) * 1.2;
    lines.forEach((line, index) => ctx.fillText(line, x + w / 2, y + h / 2 + (index - (lines.length - 1) / 2) * lineH));
  } else {
    const image = images.get(item._id);
    if (image) {
      const ratio = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      const drawW = image.naturalWidth * ratio;
      const drawH = image.naturalHeight * ratio;
      ctx.drawImage(image, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
    } else {
      ctx.fillStyle = 'rgba(120,120,128,.25)';
      ctx.fillRect(x, y, w, h);
    }
  }
  ctx.restore();
}
