const express = require('express');
const { body, query } = require('express-validator');
const VisionBoard = require('../models/VisionBoard');
const Goal = require('../models/Goal');
const { suggestGoals } = require('../services/goalSuggestions');
const { PERIODS, THEMES, TEXT_COLORS } = require('../models/VisionBoard');
const { protect } = require('../middleware/auth');
const User = require('../models/User');
const { requireObjectIds, handleValidation } = require('../utils/validate');

const router = express.Router();
router.use(protect);

const MAX_ITEMS = 40;
const MAX_UPLOAD_LENGTH = 700 * 1024; // data URL chars (~520KB image); clients resize first
const PINIMG = /^https:\/\/i\.pinimg\.com\/[\w/.-]+\.(?:jpe?g|png|webp|gif)$/i;
// Pexels photos at a chosen width, e.g. https://images.pexels.com/photos/123/pexels-photo-123.jpeg?auto=compress&cs=tinysrgb&w=1600
const PEXELS_IMG = /^https:\/\/images\.pexels\.com\/photos\/\d+\/[\w.-]+\.(?:jpe?g|png|webp)(?:\?[\w=&%.,-]*)?$/i;
const PEXELS_PAGE = /^https:\/\/www\.pexels\.com\/photo\/[\w%-]+\/?$/i;
// Unsplash photos are hotlinked from their CDN (their rule), sized with imgix parameters.
const UNSPLASH_IMG = /^https:\/\/images\.unsplash\.com\/photo-[\w-]+\?[\w=&%.,-]*$/i;
const UNSPLASH_PAGE = /^https:\/\/unsplash\.com\/photos\/[\w-]+\/?(?:\?[\w=&%.-]*)?$/i;
const UNSPLASH_DOWNLOAD = /^https:\/\/api\.unsplash\.com\/photos\/[\w-]+\/download(?:\?[\w=&%.-]*)?$/i;
const UPLOAD = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const PINTEREST_HOST = /(^|\.)pinterest\.(?:com|[a-z]{2,3}(?:\.[a-z]{2})?)$/i;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const boardKey = [
  body('year').isInt({ min: 2020, max: 2100 }).withMessage('Choose a year between 2020 and 2100.').toInt(),
  body('period').isIn(PERIODS).withMessage('Choose a valid period.')
];

const summarize = board => ({
  _id: board._id,
  year: board.year,
  period: board.period,
  title: board.title,
  theme: board.theme,
  count: board.items.length,
  updatedAt: board.updatedAt
});

// GET /api/vision/boards?year=2027 - Which periods already have boards (for the period picker)
router.get('/boards', [query('year').isInt({ min: 2020, max: 2100 }).toInt(), handleValidation], async (req, res) => {
  try {
    const boards = await VisionBoard.find({ owner: req.user._id, year: req.query.year }).select('year period title theme items._id updatedAt');
    res.json({ boards: boards.map(summarize) });
  } catch (error) {
    console.error('List vision boards error:', error);
    res.status(500).json({ message: 'Could not load your vision boards.' });
  }
});

// GET /api/vision?year=2027&period=year - One board (an unsaved empty board if none yet)
router.get('/', [
  query('year').isInt({ min: 2020, max: 2100 }).withMessage('Choose a valid year.').toInt(),
  query('period').isIn(PERIODS).withMessage('Choose a valid period.'),
  handleValidation
], async (req, res) => {
  try {
    const board = await VisionBoard.findOne({ owner: req.user._id, year: req.query.year, period: req.query.period });
    res.json({ board: board || { _id: null, year: req.query.year, period: req.query.period, title: '', theme: 'lime', items: [] } });
  } catch (error) {
    console.error('Get vision board error:', error);
    res.status(500).json({ message: 'Could not load this vision board.' });
  }
});

// GET /api/vision/suggestions?year=2027&period=year - Goals (with dated steps) suggested from what's on the board
router.get('/suggestions', [
  query('year').isInt({ min: 2020, max: 2100 }).toInt(),
  query('period').isIn(PERIODS),
  handleValidation
], async (req, res) => {
  try {
    const [board, goals] = await Promise.all([
      VisionBoard.findOne({ owner: req.user._id, year: req.query.year, period: req.query.period }).select('year period items.type items.text items.topic items.caption'),
      Goal.find({ owner: req.user._id, isActive: true }).select('title')
    ]);
    res.json({ suggestions: board ? suggestGoals({ board, existingTitles: goals.map(goal => goal.title) }) : [] });
  } catch (error) {
    console.error('Goal suggestions error:', error);
    res.status(500).json({ message: 'Could not suggest goals.' });
  }
});

// PUT /api/vision - Create or update a board's title/theme
router.put('/', [
  ...boardKey,
  body('title').optional().isString().trim().isLength({ max: 60 }).withMessage('Titles can be up to 60 characters.'),
  body('theme').optional().isIn(THEMES),
  handleValidation
], async (req, res) => {
  try {
    const update = {};
    if (req.body.title !== undefined) update.title = req.body.title;
    if (req.body.theme !== undefined) update.theme = req.body.theme;
    const board = await VisionBoard.findOneAndUpdate(
      { owner: req.user._id, year: req.body.year, period: req.body.period },
      { $set: update, $setOnInsert: { owner: req.user._id, year: req.body.year, period: req.body.period } },
      { new: true, upsert: true, runValidators: true }
    );
    res.json({ board });
  } catch (error) {
    console.error('Save vision board error:', error);
    res.status(500).json({ message: 'Could not save this vision board.' });
  }
});

// POST /api/vision/items - Add an image (Pinterest or upload) or a words card
router.post('/items', [
  ...boardKey,
  body('item.type').isIn(['image', 'text']).withMessage('Choose an image or words.'),
  body('item.caption').optional().isString().trim().isLength({ max: 80 }).withMessage('Captions can be up to 80 characters.'),
  body('item').custom(item => {
    if (item.type === 'text') {
      if (typeof item.text !== 'string' || !item.text.trim() || item.text.trim().length > 120) throw new Error('Words cards need 1–120 characters.');
      if (item.color && !TEXT_COLORS.includes(item.color)) throw new Error('Choose a valid color.');
      return true;
    }
    if (item.source === 'pinterest' && typeof item.imageUrl === 'string' && PINIMG.test(item.imageUrl)) return true;
    if (item.source === 'openverse' && typeof item.imageUrl === 'string' && OPENVERSE_IMG.test(item.imageUrl)) return true;
    if (item.source === 'pexels' && typeof item.imageUrl === 'string' && PEXELS_IMG.test(item.imageUrl)) return true;
    if (item.source === 'unsplash' && typeof item.imageUrl === 'string' && UNSPLASH_IMG.test(item.imageUrl)) return true;
    if (item.source === 'upload' && typeof item.imageUrl === 'string' && item.imageUrl.length <= MAX_UPLOAD_LENGTH && UPLOAD.test(item.imageUrl)) return true;
    throw new Error('Add a Pinterest image or upload a JPEG, PNG or WebP under 500 KB.');
  }),
  handleValidation
], async (req, res) => {
  try {
    const { item } = req.body;
    const clean = item.type === 'text'
      ? { type: 'text', text: item.text.trim(), color: item.color || 'lime', caption: '' }
      : {
        type: 'image',
        imageUrl: item.imageUrl,
        source: item.source,
        sourceUrl: typeof item.sourceUrl === 'string' && ((item.source === 'pinterest' && /^https:\/\//.test(item.sourceUrl)) || (item.source === 'pexels' && PEXELS_PAGE.test(item.sourceUrl)) || (item.source === 'unsplash' && UNSPLASH_PAGE.test(item.sourceUrl))) ? item.sourceUrl.slice(0, 500) : '',
        width: Number(item.width) || undefined,
        height: Number(item.height) || undefined,
        topic: typeof item.topic === 'string' ? item.topic.replace(/[^\p{L}\p{N} &'-]/gu, '').trim().slice(0, 40) : '',
        caption: (item.caption || '').trim()
      };

    const board = await VisionBoard.findOneAndUpdate(
      { owner: req.user._id, year: req.body.year, period: req.body.period, [`items.${MAX_ITEMS - 1}`]: { $exists: false } },
      { $push: { items: clean }, $setOnInsert: { owner: req.user._id, year: req.body.year, period: req.body.period } },
      { new: true, upsert: true, runValidators: true }
    ).catch(error => {
      // Upsert collides with an existing full board → the board is at its limit.
      if (error.code === 11000) return null;
      throw error;
    });
    if (!board) return res.status(400).json({ message: `A board can hold up to ${MAX_ITEMS} items.` });
    // Unsplash asks apps to report when someone uses a photo (it credits the photographer).
    if (clean.source === 'unsplash' && typeof item.downloadLocation === 'string' && UNSPLASH_DOWNLOAD.test(item.downloadLocation) && process.env.UNSPLASH_ACCESS_KEY) {
      fetch(item.downloadLocation, { headers: { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(8000) }).catch(() => {});
    }
    res.status(201).json({ board });
  } catch (error) {
    console.error('Add vision item error:', error);
    res.status(500).json({ message: 'Could not add this to your board.' });
  }
});

// PATCH /api/vision/:boardId/items/:itemId - Edit caption / words / color
router.patch('/:boardId/items/:itemId', [
  requireObjectIds('boardId', 'itemId'),
  body('caption').optional().isString().trim().isLength({ max: 80 }),
  body('text').optional().isString().trim().isLength({ min: 1, max: 120 }).withMessage('Words cards need 1–120 characters.'),
  body('color').optional().isIn(TEXT_COLORS),
  handleValidation
], async (req, res) => {
  try {
    const board = await VisionBoard.findOne({ _id: req.params.boardId, owner: req.user._id });
    const item = board?.items.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: 'Item not found.' });
    ['caption', 'text', 'color'].forEach(field => { if (req.body[field] !== undefined) item[field] = req.body[field]; });
    await board.save();
    res.json({ board });
  } catch (error) {
    console.error('Update vision item error:', error);
    res.status(500).json({ message: 'Could not update this item.' });
  }
});

// PUT /api/vision/:boardId/order - Reorder items  body: { order: [itemId, ...] }
router.put('/:boardId/order', [requireObjectIds('boardId'), body('order').isArray({ max: MAX_ITEMS }), handleValidation], async (req, res) => {
  try {
    const board = await VisionBoard.findOne({ _id: req.params.boardId, owner: req.user._id });
    if (!board) return res.status(404).json({ message: 'Board not found.' });
    const position = new Map(req.body.order.map((id, index) => [String(id), index]));
    board.items.sort((a, b) => (position.get(String(a._id)) ?? 999) - (position.get(String(b._id)) ?? 999));
    await board.save();
    res.json({ board });
  } catch (error) {
    console.error('Reorder vision items error:', error);
    res.status(500).json({ message: 'Could not reorder your board.' });
  }
});

// DELETE /api/vision/:boardId/items/:itemId
router.delete('/:boardId/items/:itemId', requireObjectIds('boardId', 'itemId'), async (req, res) => {
  try {
    const board = await VisionBoard.findOneAndUpdate(
      { _id: req.params.boardId, owner: req.user._id },
      { $pull: { items: { _id: req.params.itemId } } },
      { new: true }
    );
    if (!board) return res.status(404).json({ message: 'Board not found.' });
    res.json({ board });
  } catch (error) {
    console.error('Delete vision item error:', error);
    res.status(500).json({ message: 'Could not remove this item.' });
  }
});

/* ---------- Pinterest ---------- */

const isPinterestHost = hostname => PINTEREST_HOST.test(hostname) || hostname === 'pin.it';

/** Follows redirects manually so every hop stays on Pinterest (no open SSRF). */
// Browser-like headers matter: with a bare `Accept: text/html`, Pinterest drip-feeds the page for 20s+.
const fetchPinterestPage = async (startUrl, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8') => {
  let url = new URL(startUrl);
  for (let hop = 0; hop < 5; hop += 1) {
    if (url.protocol !== 'https:' || !isPinterestHost(url.hostname)) throw Object.assign(new Error('not pinterest'), { status: 400 });
    const response = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': BROWSER_UA, Accept: accept, 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(15000) });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      url = new URL(response.headers.get('location'), url);
      continue;
    }
    if (!response.ok) throw Object.assign(new Error('fetch failed'), { status: 502 });
    return { finalUrl: url, html: (await response.text()).slice(0, 2_000_000) };
  }
  throw Object.assign(new Error('too many redirects'), { status: 502 });
};

const metaContent = (html, property) => {
  const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]*>`, 'i'))?.[0];
  return tag?.match(/content="([^"]*)"/i)?.[1]?.replace(/&amp;/g, '&') || '';
};

/** Prefer the full-size original when Pinterest has it; fall back to the 736px version. */
const bestImageUrl = async imageUrl => {
  const original = imageUrl.replace(/\/(?:\d+x(?:\d+)?|originals)\//, '/originals/');
  if (original === imageUrl) return imageUrl;
  try {
    const head = await fetch(original, { method: 'HEAD', signal: AbortSignal.timeout(6000) });
    return head.ok ? original : imageUrl;
  } catch { return imageUrl; }
};

// POST /api/vision/resolve  { url } - Pin link (pinterest.com/pin/…, pin.it/…) or direct i.pinimg.com image → image URL
router.post('/resolve', [body('url').isString().trim().isLength({ min: 8, max: 500 }).withMessage('Paste a Pinterest link.'), handleValidation], async (req, res) => {
  try {
    let parsed;
    try { parsed = new URL(req.body.url.trim()); } catch { return res.status(400).json({ message: 'That doesn’t look like a link. Paste a Pinterest pin URL.' }); }

    if (parsed.hostname === 'i.pinimg.com') {
      if (!PINIMG.test(parsed.href)) return res.status(400).json({ message: 'That Pinterest image link isn’t supported.' });
      return res.json({ imageUrl: await bestImageUrl(parsed.href), sourceUrl: '', title: '' });
    }
    if (!isPinterestHost(parsed.hostname)) {
      return res.status(400).json({ message: 'Paste a link from Pinterest (pinterest.com/pin/… or pin.it/…). For other images, use Upload.' });
    }

    const { finalUrl, html } = await fetchPinterestPage(parsed.href);
    const image = metaContent(html, 'og:image');
    if (!finalUrl.pathname.startsWith('/pin/') || !PINIMG.test(image)) {
      return res.status(404).json({ message: 'We couldn’t find an image on that link. Open the pin on Pinterest and copy its link again.' });
    }
    res.json({
      imageUrl: await bestImageUrl(image),
      sourceUrl: `https://www.pinterest.com${finalUrl.pathname}`,
      title: (metaContent(html, 'og:description') || metaContent(html, 'og:title')).slice(0, 80),
      width: Number(metaContent(html, 'og:image:width')) || undefined,
      height: Number(metaContent(html, 'og:image:height')) || undefined
    });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: 'Only Pinterest links are supported here.' });
    console.error('Resolve pin error:', error.message);
    res.status(502).json({ message: 'Pinterest didn’t respond. Check the link or try again in a moment.' });
  }
});

/* ---------- Inspiration gallery (public Pinterest RSS feeds) ---------- */

// Pinterest's own public boards that still publish RSS feeds. 'featured:latest' mixes them all.
const FEATURED_SOURCES = [
  { url: 'https://www.pinterest.com/pinterest/', label: 'Pinterest — latest ideas' },
  { url: 'https://www.pinterest.com/pinterest/pinterest-predicts-2024/', label: 'Pinterest Predicts — trends' },
  { url: 'https://www.pinterest.com/pinterest/home-decor/', label: 'Pinterest — home ideas' }
];
const RESERVED_PATHS = new Set(['pin', 'search', 'ideas', 'today', 'settings', 'business', '_saved', '_created']);
const MAX_SOURCES = 10;

const decodeEntities = text => text
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

/** pinterest.com/<user>/ → <user>/feed.rss ; pinterest.com/<user>/<board>/ → <user>/<board>.rss */
const feedUrlFor = raw => {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || !PINTEREST_HOST.test(url.hostname)) return null;
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length || parts.length > 2 || RESERVED_PATHS.has(parts[0]) || parts.some(part => !/^[\w.-]{1,80}$/.test(part))) return null;
  const canonical = `https://www.pinterest.com/${parts.join('/')}/`;
  const feed = parts.length === 1 ? `https://www.pinterest.com/${parts[0]}/feed.rss` : `https://www.pinterest.com/${parts[0]}/${parts[1]}.rss`;
  return { canonical, feed, label: parts.length === 1 ? `@${parts[0]}` : `${parts[1].replace(/-/g, ' ')} · @${parts[0]}` };
};

const readFeed = async feedUrl => {
  const { html } = await fetchPinterestPage(feedUrl, 'application/rss+xml, application/xml;q=0.9, */*;q=0.8');
  const items = html.split('<item>').slice(1).map(chunk => {
    const link = chunk.match(/<link>(https:\/\/www\.pinterest\.[^<]+\/pin\/[\w-]+\/?)<\/link>/)?.[1];
    const description = decodeEntities(chunk.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '');
    const thumb = description.match(/src="(https:\/\/i\.pinimg\.com\/[^"]+)"/)?.[1];
    const title = decodeEntities(chunk.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim();
    if (!link || !thumb || !PINIMG.test(thumb)) return null;
    // 474px tiles look sharp in the gallery at about a quarter of the 736px bytes; the board keeps 736px.
    return { pinUrl: link, thumbUrl: thumb.replace(/\/\d+x(?:\d+)?\//, '/474x/'), imageUrl: thumb.replace(/\/\d+x(?:\d+)?\//, '/736x/'), title: title.slice(0, 80) };
  }).filter(Boolean);
  return items.slice(0, 50);
};

const FEED_TTL = 15 * 60 * 1000;
const feedCache = new Map(); // feed url -> { at, pins } or in-flight promise
/** Cached feed read: Pinterest is asked at most every 15 minutes per board, and parallel callers share one request. */
const cachedFeed = async feedUrl => {
  const hit = feedCache.get(feedUrl);
  if (hit?.pins && Date.now() - hit.at < FEED_TTL) return hit.pins;
  if (hit?.promise) return hit.promise;
  const promise = readFeed(feedUrl)
    .then(pins => { feedCache.set(feedUrl, { at: Date.now(), pins }); return pins; })
    .catch(error => { if (hit?.pins) { feedCache.set(feedUrl, hit); return hit.pins; } feedCache.delete(feedUrl); throw error; });
  feedCache.set(feedUrl, { ...hit, promise });
  return promise;
};
/** Every featured board, newest pins of each interleaved and de-duplicated. */
const latestPins = async () => {
  const lists = await Promise.all(FEATURED_SOURCES.map(source => cachedFeed(feedUrlFor(source.url).feed).catch(() => [])));
  const seen = new Set();
  const out = [];
  for (let i = 0; i < 50; i += 1) {
    lists.forEach(list => { const pin = list[i]; if (pin && !seen.has(pin.pinUrl)) { seen.add(pin.pinUrl); out.push(pin); } });
  }
  return out;
};
// Warm the Pinterest feeds so the first gallery open is instant (3 small RSS requests).
setTimeout(() => latestPins().catch(() => {}), 2000).unref?.();

// GET /api/vision/gallery?source=<pinterest profile or board url> (or source=featured:0)
router.get('/gallery', [query('source').isString().isLength({ min: 1, max: 300 }), handleValidation], async (req, res) => {
  try {
    if (req.query.source === 'featured:latest') {
      return res.json({ source: { url: 'https://www.pinterest.com/ideas/', label: 'Pinterest — latest ideas' }, pins: await latestPins() });
    }
    const featured = /^featured:(\d)$/.exec(req.query.source);
    const target = featured ? FEATURED_SOURCES[Number(featured[1])] : { url: req.query.source };
    const parsed = target && feedUrlFor(target.url);
    if (!parsed) return res.status(400).json({ message: 'Paste a Pinterest profile or board link, like pinterest.com/name/board-name.' });
    const pins = await cachedFeed(parsed.feed);
    if (!pins.length) return res.status(404).json({ message: 'No public pins found there. Check the link, or make sure the board is public.' });
    res.json({ source: { url: parsed.canonical, label: target.label || parsed.label }, pins });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: 'Only Pinterest links are supported.' });
    console.error('Gallery error:', error.message);
    res.status(502).json({ message: 'Pinterest didn’t respond. Check the link — boards must be public — or try again.' });
  }
});

// GET /api/vision/sources - Featured + my saved Pinterest sources
router.get('/sources', async (req, res) => {
  const user = await User.findById(req.user._id).select('inspirationSources');
  res.json({
    featured: [{ id: 'featured:latest', label: 'Pinterest — latest ideas' }, ...FEATURED_SOURCES.slice(1).map((source, index) => ({ ...source, id: `featured:${index + 1}` }))],
    mine: user.inspirationSources || []
  });
});

// POST /api/vision/sources { url } - Save a Pinterest profile/board to browse later
router.post('/sources', [body('url').isString().isLength({ max: 300 }), handleValidation], async (req, res) => {
  const parsed = feedUrlFor(req.body.url.trim());
  if (!parsed) return res.status(400).json({ message: 'Paste a Pinterest profile or board link, like pinterest.com/name/board-name.' });
  const user = await User.findById(req.user._id).select('inspirationSources');
  if (user.inspirationSources.some(source => source.url === parsed.canonical)) return res.json({ mine: user.inspirationSources });
  if (user.inspirationSources.length >= MAX_SOURCES) return res.status(400).json({ message: `You can save up to ${MAX_SOURCES} sources.` });
  user.inspirationSources.push({ url: parsed.canonical, label: parsed.label });
  await user.save();
  res.status(201).json({ mine: user.inspirationSources });
});

// DELETE /api/vision/sources?url=...
router.delete('/sources', [query('url').isString(), handleValidation], async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user._id, { $pull: { inspirationSources: { url: req.query.url } } }, { new: true }).select('inspirationSources');
  res.json({ mine: user.inspirationSources });
});

/* ---------- Keyword search (Openverse: free, openly licensed photos, no API key) ---------- */

const OPENVERSE = 'https://api.openverse.org/v1/images/';
const OPENVERSE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Full-size image served by Openverse itself (works even when the original host blocks hotlinking).
const openverseImage = id => `${OPENVERSE}${id}/thumb/?full_size=true`;
const OPENVERSE_IMG = /^https:\/\/api\.openverse\.org\/v1\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/thumb\/\?full_size=true$/i;
const OPENVERSE_UA = 'AccountableVisionBoard/1.0';
const SEARCH_TTL = 6 * 60 * 60 * 1000;
const searchCache = new Map(); // `${q}|${page}` -> { at, data }  (keeps us well inside Openverse's anonymous rate limit)

const remember = (map, key, value, limit) => {
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
};


/* Optional Openverse API key (OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET): raises the anonymous
   limit of a few hundred searches a day to thousands. Register once at https://api.openverse.org/v1/#tag/auth */
let openverseToken = null; // { value, expires }
const openverseAuth = async () => {
  const { OPENVERSE_CLIENT_ID: id, OPENVERSE_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) return null;
  if (openverseToken && Date.now() < openverseToken.expires) return openverseToken.value;
  try {
    const response = await fetch(`${OPENVERSE.replace('images/', '')}auth_tokens/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': OPENVERSE_UA },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return null;
    const data = await response.json();
    openverseToken = { value: data.access_token, expires: Date.now() + (data.expires_in - 300) * 1000 };
    return openverseToken.value;
  } catch { return null; }
};

const openverseGet = async url => {
  const token = await openverseAuth();
  const headers = { 'User-Agent': OPENVERSE_UA, Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (response.status === 429) throw Object.assign(new Error('rate limited'), { status: 429 });
  if (response.status === 404) throw Object.assign(new Error('not found'), { status: 404 });
  if (!response.ok) throw Object.assign(new Error(`openverse ${response.status}`), { status: 502 });
  return response.json();
};

// Stock-photo sources first (clean, aspirational images); all sources when a rare phrase needs it.
const STOCK = 'stocksnap,rawpixel';
const NOT_PHOTO = /\b(sticker|png|vector|illustration|clipart|clip art|icon|drawing|engraving|lithograph|poster|logo|mockup)\b/i;
const inflight = new Map(); // same search from several people at once shares one request

const searchPage = (q, page, sources) => {
  const key = `${q.toLowerCase()}|${sources}|${page}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL) return Promise.resolve(hit.data);
  if (inflight.has(key)) return inflight.get(key);
  // Anonymous requests are capped at 20 a page; a key allows more.
  const params = new URLSearchParams({ q, page: String(page), page_size: openverseToken ? '40' : '20', category: 'photograph', mature: 'false' });
  if (sources) params.set('source', sources);
  const promise = openverseGet(`${OPENVERSE}?${params}`)
    .then(data => { remember(searchCache, key, { at: Date.now(), data }, 800); return data; })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
};

/* ---------- Sentences → keywords ---------- */
const STOP_WORDS = new Set(('a an the and or but if then so of to in on at by for with from into onto about over under up down out off ' +
  'i me my mine myself we us our you your he him his she her it its they them their this that these those ' +
  'am is are was were be been being have has had do does did doing will would shall should can could may might must ' +
  'want wants wanted wish wishes hope hoping need needs like love would going gonna get gets getting become becoming ' +
  'some any more most very really just also too much many lot lots every each all own new year years day days next ' +
  'please show find picture pictures image images photo photos pic pics vision board goal goals dream dreams ' +
  'someday one two three ten when where how what who which while than as not no yes ' +
  'buy bought own owning have having go goes went visit visiting live living start starting make making take taking see seeing run open').split(' '));

// Everyday and British words → the words photo libraries tag with.
const SYNONYMS = {
  lady: 'woman', ladies: 'women', girl: 'woman', girls: 'women', gal: 'woman', female: 'woman', guy: 'man', guys: 'men', gentleman: 'man', male: 'man',
  aeroplane: 'airplane', aeroplanes: 'airplane', plane: 'airplane', planes: 'airplane', jet: 'airplane', flight: 'airplane', flying: 'airplane',
  holiday: 'vacation', holidays: 'vacation', flat: 'apartment', mum: 'mom', mummy: 'mom', colour: 'color', colours: 'colors', jewellery: 'jewelry',
  gym: 'gym', workout: 'workout', car: 'car', automobile: 'car', kids: 'children', kid: 'child', hubby: 'husband', wifey: 'wife', bae: 'couple',
  cash: 'money', wealth: 'money', rich: 'luxury', mansion: 'luxury house', graduation: 'graduation', uni: 'university', varsity: 'university'
};

const INSIDE_WORDS = new Set(['in', 'inside', 'aboard', 'onboard', 'within']);
// Enclosed places and vehicles where "inside" changes what the photo shows.
const PLACES = new Set(('airplane car bus train taxi limousine yacht boat ship cabin house home apartment room bedroom bathroom kitchen ' +
  'office studio gym library classroom restaurant cafe church hospital mall store shop hotel suite lounge airport mansion villa').split(' '));

/** "I want to travel the world in business class" → ["travel", "world", "business", "class"] */
// Phrases that mean something different from their words on their own.
const PHRASES = [[/\b(business|first|economy) class\b/g, '$1 class airplane'], [/\bprivate (jet|plane)\b/g, 'private jet'], [/\bsix pack\b/g, 'abs fitness']];
const keywordsOf = text => {
  const words = PHRASES.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), text.toLowerCase()).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).map(word => word.replace(/^['-]+|['-]+$/g, '').replace(/'s$/, ''));
  const kept = [];
  let inside = false; // "a lady IN an aeroplane": keep the "inside" meaning when it leads to a place or vehicle
  words.forEach(word => {
    if (INSIDE_WORDS.has(word)) { inside = true; return; }
    if (word.length < 2 || STOP_WORDS.has(word)) return;
    const mapped = SYNONYMS[word] || word;
    if (inside && PLACES.has(mapped) && !kept.includes('inside')) kept.push('inside');
    inside = false;
    kept.push(mapped);
  });
  return [...new Set(kept)].slice(0, 5);
};

/** Ever-shorter phrasings to try when a long phrase finds too little. */
const fallbacks = words => {
  const out = [];
  for (let n = words.length - 1; n >= 2; n -= 1) out.push(words.slice(0, n).join(' '));
  if (words.length > 2) out.push(words.slice(-2).join(' '));
  if (words.length > 1) out.push(words[0]);
  return [...new Set(out)];
};

const cleanPhotos = data => (data?.results || []).filter(photo => OPENVERSE_ID.test(photo.id || '') && !NOT_PHOTO.test(photo.title || ''));
const ENOUGH = 12;

/**
 * Best photos for a phrase in as few Openverse calls as possible: stock sources first, then every
 * source, then shorter phrasings. Remembers what worked so the next visitor needs one cached call.
 */
const planCache = new Map(); // phrase -> { at, q, sources, pages }
const findPhotos = async (phrase, fresh) => {
  const words = keywordsOf(phrase);
  const base = words.length ? words.join(' ') : phrase.toLowerCase();
  const planned = planCache.get(base);
  if (planned && Date.now() - planned.at < SEARCH_TTL) {
    const page = fresh ? 1 + Math.floor(Math.random() * planned.pages) : 1;
    const data = await searchPage(planned.q, page, planned.sources).catch(() => searchPage(planned.q, 1, planned.sources));
    return { q: planned.q, words, data };
  }
  // One call for most searches. When a long phrase finds too little, the next few phrasings go out
  // together (not one by one) and the most specific one with enough photos wins.
  const first = await searchPage(base, 1, STOCK);
  let best = { q: base, sources: STOCK, data: first, count: cleanPhotos(first).length };
  if (best.count < ENOUGH) {
    const attempts = [[base, ''], ...fallbacks(words).flatMap(q => [[q, STOCK], [q, '']])].slice(0, 4);
    const results = await Promise.all(attempts.map(([q, sources]) => searchPage(q, 1, sources).then(data => ({ q, sources, data, count: cleanPhotos(data).length })).catch(() => null)));
    const found = results.filter(Boolean);
    best = found.find(result => result.count >= ENOUGH) || [best, ...found].reduce((top, result) => (result.count > top.count ? result : top));
  }
  remember(planCache, base, { at: Date.now(), q: best.q, sources: best.sources, pages: Math.max(1, Math.min(best.data.page_count || 1, 10)) }, 800);
  return { q: best.q, words, data: best.data };
};

/**
 * Related searches: the phrase's own shorter forms, then the subjects that tag the most results
 * (machine-made, English, plain-word tags only, so names and place spellings stay out).
 */
const relatedSearches = (photos, words, q) => {
  const skip = new Set([...words, ...q.split(' ')]);
  const counts = new Map();
  photos.forEach(photo => {
    const names = new Set((photo.tags || []).map(tag => String(tag.name || '').toLowerCase().trim()));
    names.forEach(name => {
      if (!/^[a-z]{3,16}(?: [a-z]{3,16})?$/.test(name) || skip.has(name) || STOP_WORDS.has(name)) return;
      counts.set(name, (counts.get(name) || 0) + 1);
    });
  });
  const need = Math.max(2, Math.round(photos.length * 0.12)); // a subject shared by a good share of the photos
  const fromTags = [...counts.entries()].filter(([, count]) => count >= need).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const shorter = words.length > 1 ? fallbacks(words).filter(text => text !== q) : [];
  const combos = words.length === 1 ? fromTags.slice(0, 3).map(name => `${words[0]} ${name}`) : [];
  return [...new Set([...shorter.slice(0, 2), ...fromTags.slice(0, 6), ...combos])].slice(0, 8);
};

/** Pinterest pins from the cached featured boards whose titles share a word with the search. */
/**
 * Pinterest pins from the cached featured boards that are clearly about the search: the title must
 * contain every search word (as the start of a word, so "plan" never matches "airplane").
 */
const pinterestMatches = async words => {
  const terms = words.filter(word => word !== 'inside' && word.length > 2);
  if (!terms.length) return [];
  const patterns = terms.map(word => new RegExp(`\\b${word.slice(0, Math.max(4, word.length - 2)).replace(/[^\p{L}\p{N}]/gu, '')}`, 'iu'));
  const pins = await latestPins().catch(() => []);
  return pins.filter(pin => pin.title && patterns.every(pattern => pattern.test(pin.title))).slice(0, 12);
};

/* ---------- Pexels (PEXELS_API_KEY): modern lifestyle photos of real people, matched closely to the words ---------- */
const PEXELS = 'https://api.pexels.com/v1/search';
const pexelsAt = (photo, width) => `${photo.src.original.split('?')[0]}?auto=compress&cs=tinysrgb&w=${width}`;
const pexelsSearch = (q, page) => {
  const key = `pexels|${q.toLowerCase()}|${page}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL) return Promise.resolve(hit.data);
  if (inflight.has(key)) return inflight.get(key);
  const params = new URLSearchParams({ query: q, page: String(page), per_page: '40' });
  const promise = fetch(`${PEXELS}?${params}`, { headers: { Authorization: process.env.PEXELS_API_KEY }, signal: AbortSignal.timeout(10000) })
    .then(response => {
      if (response.status === 429) throw Object.assign(new Error('rate limited'), { status: 429 });
      if (!response.ok) throw Object.assign(new Error(`pexels ${response.status}`), { status: 502 });
      return response.json();
    })
    .then(data => { remember(searchCache, key, { at: Date.now(), data }, 800); return data; })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
};
const pexelsPin = photo => ({
  id: `pexels-${photo.id}`,
  provider: 'pexels',
  thumbUrl: pexelsAt(photo, 500), // sharp on retina gallery tiles, about 40 KB
  imageUrl: pexelsAt(photo, 1600), // board and wallpaper quality, a few hundred KB
  sourceUrl: photo.url,
  width: photo.width,
  height: photo.height,
  title: (photo.alt || '').slice(0, 80),
  credit: photo.photographer || ''
});
// Words that fill photo captions without being a subject worth searching.
const CAPTION_FILLER = ('person people photo photography image picture wearing sitting standing holding looking walking lying young beautiful ' +
  'near during daytime nighttime beside behind front next side between across along through while large small little white black blue ' +
  'brown gray grey green yellow orange pink purple colored color assorted closeup close shallow focus selective view shot scale ' +
  'inside outside indoor outdoor face couple group womans mans').split(' ');

/** Related searches from Pexels' photo descriptions: the subjects that come up most often. */
const relatedFromText = (texts, words, q) => {
  const skip = new Set([...words, ...q.split(' '), ...CAPTION_FILLER]);
  const counts = new Map();
  texts.forEach(text => new Set(String(text).toLowerCase().match(/[a-z]{4,14}/g) || []).forEach(word => {
    if (skip.has(word) || STOP_WORDS.has(word)) return;
    counts.set(word, (counts.get(word) || 0) + 1);
  }));
  const anchor = words[words.length - 1] || q;
  const need = Math.max(2, Math.round(texts.length * 0.08));
  const top = [...counts.entries()].filter(([, count]) => count >= need).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([word]) => `${anchor} ${word}`);
  const shorter = words.length > 1 ? fallbacks(words).filter(text => text !== q) : [];
  return [...new Set([...shorter.slice(0, 2), ...top])].slice(0, 8);
};
const pexelsPages = new Map(); // phrase -> pages available, so "New images" can pick another page
const findPexels = async (phrase, fresh) => {
  const words = keywordsOf(phrase);
  const q = words.length ? words.join(' ') : phrase.toLowerCase();
  const pages = pexelsPages.get(q) || 1;
  const page = fresh ? 1 + Math.floor(Math.random() * Math.min(pages, 8)) : 1;
  let data = await pexelsSearch(q, page);
  let used = q;
  // Long phrases: if the whole phrase finds little, try it shorter.
  if ((data.photos || []).length < ENOUGH && words.length > 2) {
    const shorter = words.slice(0, 2).join(' ');
    const more = await pexelsSearch(shorter, 1).catch(() => null);
    if (more && (more.photos || []).length > (data.photos || []).length) { data = more; used = shorter; }
  }
  remember(pexelsPages, q, Math.max(1, Math.ceil((data.total_results || 0) / 40)), 800);
  return { q: used, words, photos: data.photos || [] };
};

/* ---------- Unsplash (UNSPLASH_ACCESS_KEY): high-quality photos of real people, ranked by relevance ---------- */
const UNSPLASH = 'https://api.unsplash.com/search/photos';
const UTM = 'utm_source=doerstab&utm_medium=referral';
const unsplashAt = (photo, width) => `${photo.urls.raw}&w=${width}&q=80&auto=format&fit=max`;
const unsplashSearch = (q, page) => {
  const key = `unsplash|${q.toLowerCase()}|${page}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL) return Promise.resolve(hit.data);
  if (inflight.has(key)) return inflight.get(key);
  const params = new URLSearchParams({ query: q, page: String(page), per_page: '30', content_filter: 'high' });
  const promise = fetch(`${UNSPLASH}?${params}`, { headers: { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(10000) })
    .then(response => {
      if (response.status === 403 || response.status === 429) throw Object.assign(new Error('rate limited'), { status: 429 });
      if (!response.ok) throw Object.assign(new Error(`unsplash ${response.status}`), { status: 502 });
      return response.json();
    })
    .then(data => {
      // Unsplash+ (paid) photos can't be used for free, so they're left out.
      const clean = { ...data, photos: (data.results || []).filter(photo => !photo.premium && UNSPLASH_IMG.test(photo.urls?.raw || '')) };
      remember(searchCache, key, { at: Date.now(), data: clean }, 800);
      return clean;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
};
const unsplashPin = photo => ({
  id: `unsplash-${photo.id}`,
  provider: 'unsplash',
  thumbUrl: unsplashAt(photo, 500), // gallery tile, about 40 KB
  imageUrl: unsplashAt(photo, 1600), // board and wallpaper quality
  sourceUrl: `${photo.links.html}?${UTM}`,
  downloadLocation: photo.links.download_location,
  width: photo.width,
  height: photo.height,
  title: (photo.alt_description || photo.description || '').slice(0, 80),
  credit: photo.user?.name || '',
  creditUrl: photo.user?.links?.html ? `${photo.user.links.html}?${UTM}` : ''
});

/** One relevance-ranked provider (Unsplash or Pexels): whole phrase first, a shorter one if that finds little. */
const findRanked = async (search, perPage, phrase, fresh) => {
  const words = keywordsOf(phrase);
  const q = words.length ? words.join(' ') : phrase.toLowerCase();
  const pagesKey = `${search === unsplashSearch ? 'u' : 'p'}|${q}`;
  const pages = pexelsPages.get(pagesKey) || 1;
  const page = fresh ? 1 + Math.floor(Math.random() * Math.min(pages, 8)) : 1;
  let data = await search(q, page);
  let used = q;
  if ((data.photos || []).length < ENOUGH && words.length > 2) {
    const shorter = words.slice(0, 2).join(' ');
    const more = await search(shorter, 1).catch(() => null);
    if (more && (more.photos || []).length > (data.photos || []).length) { data = more; used = shorter; }
  }
  remember(pexelsPages, pagesKey, Math.max(1, Math.ceil((data.total || data.total_results || 0) / perPage)), 800);
  return { q: used, words, photos: data.photos || [] };
};

const shuffle = list => { for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
const toPin = photo => ({
  id: photo.id,
  provider: 'openverse',
  thumbUrl: `${OPENVERSE}${photo.id}/thumb/`,
  imageUrl: openverseImage(photo.id),
  width: photo.width,
  height: photo.height,
  title: (photo.title || '').slice(0, 80),
  credit: photo.creator || ''
});

// GET /api/vision/search?q=i want to travel the world&fresh=1 - Photos for a word or a whole sentence.
// The first look at a phrase is page 1 (cached for everyone); "New images" (fresh=1) picks another page.
router.get('/search', [query('q').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Type at least 2 letters.'), handleValidation], async (req, res) => {
  const phrase = req.query.q.trim().replace(/\s+/g, ' ');
  const fresh = req.query.fresh === '1';
  try {
    res.set('Cache-Control', 'private, max-age=300');
    const pinterestPromise = pinterestMatches(keywordsOf(phrase));
    // Relevance-ranked libraries first (best matches stay on top, no shuffle); Openverse is the fallback.
    const ranked = [
      process.env.UNSPLASH_ACCESS_KEY && { name: 'unsplash', find: () => findRanked(unsplashSearch, 30, phrase, fresh), toPin: unsplashPin, text: photo => photo.alt_description || photo.description || '' },
      process.env.PEXELS_API_KEY && { name: 'pexels', find: () => findPexels(phrase, fresh), toPin: pexelsPin, text: photo => photo.alt || '' }
    ].filter(Boolean);
    for (const provider of ranked) {
      // eslint-disable-next-line no-await-in-loop
      const found = await provider.find().catch(error => { console.error(`${provider.name} search error:`, error.message); return null; });
      if (found && found.photos.length >= 6) {
        // Photos whose description mentions more of the words move up; ties keep the library's own ranking.
        const terms = found.q.split(' ').filter(word => word !== 'inside').map(word => word.slice(0, Math.max(4, word.length - 2)));
        const score = photo => { const text = provider.text(photo).toLowerCase(); return terms.filter(term => text.includes(term)).length; };
        const photos = found.photos.map((photo, index) => ({ photo, index, score: score(photo) })).sort((a, b) => b.score - a.score || a.index - b.index).map(entry => entry.photo);
        return res.json({ query: phrase, searched: found.q, related: relatedFromText(photos.map(provider.text), found.words, found.q), pins: photos.map(provider.toPin), pinterest: await pinterestPromise, provider: provider.name });
      }
    }
    const [{ q, words, data }, pinterest] = await Promise.all([findPhotos(phrase, fresh), pinterestPromise]);
    let photos = cleanPhotos(data);
    // Prefer photos large enough to look sharp as a wallpaper tile, when there are enough of them.
    const sharp = photos.filter(photo => !photo.width || photo.width >= 1000);
    if (sharp.length >= ENOUGH) photos = sharp;
    res.json({ query: phrase, searched: q, related: relatedSearches(photos, words, q), pins: shuffle(photos.map(toPin)), pinterest, provider: 'openverse' });
  } catch (error) {
    if (error.status === 429) return res.status(429).json({ message: 'Lots of searches right now. Try again in a minute.' });
    console.error('Image search error:', error.message);
    res.status(502).json({ message: 'Image search didn’t respond. Try again in a moment.' });
  }
});

// Topic chips are what most people tap: keep their first page ready (spread out to respect Openverse's limits).
const WARM_TOPICS = ['travel', 'education', 'fitness', 'office work', 'yoga spa', 'home interior', 'money savings', 'fashion style', 'healthy food', 'nature', 'family', 'meditation'];
const warmTopics = () => WARM_TOPICS.forEach((topic, index) => setTimeout(() => findPhotos(topic, false).catch(() => {}), 5000 * (index + 1)).unref?.());
if (process.env.NODE_ENV === 'production' || process.env.OPENVERSE_CLIENT_ID) {
  warmTopics();
  setInterval(warmTopics, SEARCH_TTL - 10 * 60 * 1000).unref?.();
}

// GET /api/vision/proxy?url=https://i.pinimg.com/... - Same-origin copy so the browser can export the board to PNG
// Openverse sits behind a firewall that blocks look-alike browser user agents from servers, so it gets an honest one.
const APP_UA = 'doerstab/1.0 (vision board export)';
const PROXY_CACHE = new Map(); // url -> { type, buffer, at }: small LRU so reopening the studio is instant
const PROXY_CACHE_MAX = 200;
const PROXY_CACHE_MS = 6 * 60 * 60 * 1000;
const cacheGet = url => {
  const hit = PROXY_CACHE.get(url);
  if (!hit || Date.now() - hit.at > PROXY_CACHE_MS) { PROXY_CACHE.delete(url); return null; }
  PROXY_CACHE.delete(url); PROXY_CACHE.set(url, hit); // mark as recently used
  return hit;
};
const cacheSet = (url, value) => {
  PROXY_CACHE.set(url, value);
  while (PROXY_CACHE.size > PROXY_CACHE_MAX) PROXY_CACHE.delete(PROXY_CACHE.keys().next().value);
};
const fetchImage = async url => {
  const upstream = await fetch(url, { headers: { 'User-Agent': OPENVERSE_IMG.test(url) ? APP_UA : BROWSER_UA, Accept: 'image/avif,image/webp,image/*' }, signal: AbortSignal.timeout(10000) });
  const type = upstream.headers.get('content-type') || '';
  if (!upstream.ok || !type.startsWith('image/')) return null;
  const buffer = Buffer.from(await upstream.arrayBuffer());
  return buffer.length > 15 * 1024 * 1024 ? null : { type, buffer, at: Date.now() };
};
router.get('/proxy', [query('url').isString(), handleValidation], async (req, res) => {
  const { url } = req.query;
  if (!PINIMG.test(url) && !OPENVERSE_IMG.test(url) && !PEXELS_IMG.test(url) && !UNSPLASH_IMG.test(url)) return res.status(400).json({ message: 'That image can’t be loaded here.' });
  try {
    let image = cacheGet(url);
    // Openverse's full-size copy can fail where its smaller thumbnail still works.
    if (!image) image = await fetchImage(url) || (OPENVERSE_IMG.test(url) ? await fetchImage(url.replace(/\?full_size=true$/i, '')) : null);
    if (!image) return res.status(502).json({ message: 'Could not load that image.' });
    cacheSet(url, image);
    res.set({ 'Content-Type': image.type, 'Cache-Control': 'private, max-age=86400' }).send(image.buffer);
  } catch (error) {
    res.status(502).json({ message: 'Could not load that image.' });
  }
});

module.exports = router;
