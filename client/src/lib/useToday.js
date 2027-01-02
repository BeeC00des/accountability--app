import { useEffect, useState } from 'react';
import { dayKey } from './format';

/*
 * Today's date on this device ("2027-01-02"), kept in sync with the real clock.
 * It changes at local midnight and whenever the app comes back into view, so a tab
 * or installed app left open for days never shows yesterday.
 */
export default function useToday() {
  const [today, setToday] = useState(() => dayKey(new Date()));
  useEffect(() => {
    let timer;
    const sync = () => setToday(current => { const now = dayKey(new Date()); return now === current ? current : now; });
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => { sync(); scheduleMidnight(); }, Math.min(next - now, 60 * 60 * 1000));
    };
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    scheduleMidnight();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', sync);
    };
  }, []);
  return today;
}
