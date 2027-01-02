import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import useToday from '../lib/useToday';
import axios from 'axios';

const AuthContext = createContext(null);
const TOKEN_KEY = 'token';

const readToken = () => { try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; } };
const writeToken = token => {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch { /* Storage may be blocked; the session still works until reload. */ }
};

export const API = axios.create({ baseURL: process.env.REACT_APP_API_URL || '/api' });

API.interceptors.request.use(config => {
  const token = readToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const browserTimezone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => { writeToken(null); setUser(null); }, []);

  // An expired or revoked token anywhere in the app signs the user out cleanly.
  useEffect(() => {
    const id = API.interceptors.response.use(response => response, error => {
      if (error.response?.status === 401 && readToken()) logout();
      return Promise.reject(error);
    });
    return () => API.interceptors.response.eject(id);
  }, [logout]);

  // Today's date on this device: when it changes (midnight, or the app reopened on a new day),
  // the account is fetched again so the streak and "checked in today" follow the real date.
  const today = useToday();
  useEffect(() => {
    if (!readToken()) { setLoading(false); return; }
    API.get('/auth/me')
      .then(response => {
        const account = response.data.user;
        setUser(account);
        // Accounts still on the UTC fallback follow this device's time zone, so their day starts at their midnight.
        const zone = browserTimezone();
        if (account && (!account.timezone || account.timezone === 'UTC') && zone && zone !== 'UTC') {
          API.put('/auth/profile', { timezone: zone }).then(() => setUser(previous => (previous ? { ...previous, timezone: zone } : previous))).catch(() => {});
        }
      })
      .catch(error => { if (error.response?.status === 401) writeToken(null); })
      .finally(() => setLoading(false));
  }, [today]);

  const login = useCallback(async (email, password) => {
    const response = await API.post('/auth/login', { email, password });
    writeToken(response.data.token);
    setUser(response.data.user);
    return response.data;
  }, []);

  const register = useCallback(async (name, email, password, referralCode) => {
    // Carry over the theme colour picked on the website so the new account looks the same.
    let accent;
    try { accent = window.localStorage.getItem('accountable-accent') || undefined; } catch { accent = undefined; }
    const response = await API.post('/auth/register', { name, email, password, timezone: browserTimezone(), referralCode: referralCode || undefined, accent });
    writeToken(response.data.token);
    setUser(response.data.user);
    return response.data;
  }, []);

  /** Signs in with a token the server already issued (e.g. after resetting a password). */
  const signInWith = useCallback((token, nextUser) => { writeToken(token); setUser(nextUser); }, []);

  // Merge partial updates (e.g. a new streak after check-in) into the signed-in user.
  const updateUser = useCallback(patch => setUser(previous => (previous ? { ...previous, ...patch } : previous)), []);

  const value = useMemo(() => ({ user, loading, login, register, logout, updateUser, signInWith, API }), [user, loading, login, register, logout, updateUser, signInWith]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
