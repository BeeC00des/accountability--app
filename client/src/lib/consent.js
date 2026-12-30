/*
 * Storage consent. keeptab uses no ads or third-party trackers; the only browser storage is:
 *  - essential: your sign-in session (always on — the app can't work without it)
 *  - preferences: appearance, theme color, sidebar state and dismissed tips (optional)
 *  - analytics: an anonymous visitor id so first-party page stats can count returning visitors (optional)
 */
const CONSENT_KEY = 'accountable-consent';
export const PREFERENCE_KEYS = ['accountable-theme', 'accountable-accent', 'accountable-sidebar-collapsed', 'accountable-setup-dismissed', 'accountable-reminder-set', 'accountable-studio', 'accountable-accent-pending', 'accountable-accent-v2', 'accountable-accent-v3'];

export const ANALYTICS_KEY = 'keeptab-visitor';

export const getConsent = () => {
  try { return { preferences: true, analytics: true, ...JSON.parse(window.localStorage.getItem(CONSENT_KEY) || '{}') }; } catch { return { preferences: true, analytics: true }; }
};

export const setConsent = consent => {
  try {
    const analytics = consent.analytics !== false;
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ preferences: Boolean(consent.preferences), analytics, updatedAt: new Date().toISOString() }));
    if (!consent.preferences) PREFERENCE_KEYS.forEach(key => window.localStorage.removeItem(key));
    if (!analytics) window.localStorage.removeItem(ANALYTICS_KEY);
  } catch { /* storage unavailable */ }
};

/** Saves a preference only if the person allows preference storage. */
export const savePreference = (key, value) => {
  if (!getConsent().preferences) return;
  try { window.localStorage.setItem(key, value); } catch { /* session only */ }
};
