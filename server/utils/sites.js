/*
 * The site addresses allowed to use this API, read from CLIENT_URL.
 * Forgiving about how the value is typed on the host: commas, spaces or semicolons between
 * addresses, quotes, a missing https://, a trailing slash or a path are all fine. Each address
 * also allows its www / non-www twin, so "https://www.keeptab.co" covers "https://keeptab.co".
 */
const normalise = raw => {
  let value = String(raw || '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `${/^(localhost|127\.)/i.test(value) ? 'http' : 'https'}://${value}`;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`.toLowerCase();
  } catch {
    return '';
  }
};

const twin = origin => {
  const url = new URL(origin);
  if (url.hostname === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) || url.hostname.endsWith('.vercel.app')) return null;
  const host = url.hostname.startsWith('www.') ? url.hostname.slice(4) : `www.${url.hostname}`;
  return `${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`;
};

/** Addresses in the order given (the first is used in emails), without their twins. */
const siteList = () => {
  const list = String(process.env.CLIENT_URL || 'http://localhost:3000').split(/[\s,;]+/).map(normalise).filter(Boolean);
  return [...new Set(list.length ? list : ['http://localhost:3000'])];
};

/** Every origin allowed to call the API: the listed sites plus their www / non-www twins. */
const allowedOrigins = () => {
  const all = new Set();
  siteList().forEach(origin => { all.add(origin); const other = twin(origin); if (other) all.add(other); });
  return [...all];
};

const isAllowedOrigin = origin => Boolean(origin) && allowedOrigins().includes(String(origin).replace(/\/+$/, '').toLowerCase());

/** The main public site, for links in emails. */
const primarySite = () => normalise(process.env.PUBLIC_SITE_URL) || siteList()[0];

module.exports = { siteList, allowedOrigins, isAllowedOrigin, primarySite, normaliseSite: normalise };
