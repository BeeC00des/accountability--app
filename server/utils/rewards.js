/** Streak rewards. Shared by the global leaderboard; the client keeps a matching copy for display. */
const REWARD_TIERS = [
  { days: 30, title: '30-day streak', prize: 'Airtime + a keeptab cup', value: '₦5,000' },
  { days: 90, title: '90-day streak', prize: 'Airtime, data + productivity kit', value: '₦10,000' },
  { days: 180, title: '180-day streak', prize: 'A keeptab cup + raw food pack', value: null },
  { days: 360, title: '360-day streak', prize: 'Food treat with the founder, swag pack + ambassador role', value: null }
];

/** Monthly points race: the top 2 by points earned in a calendar month win. PLACEHOLDER PRIZES — set your own. */
const RACE_PRIZES = [
  { place: 1, prize: '₦5,000 airtime + a keeptab cup' },
  { place: 2, prize: '₦2,500 airtime' }
];

/** The highest tier a streak has reached (or null) and the next one to aim for. */
const rewardFor = streak => {
  const reached = REWARD_TIERS.filter(tier => streak >= tier.days).pop() || null;
  const next = REWARD_TIERS.find(tier => streak < tier.days) || null;
  return { reached, next };
};

module.exports = { REWARD_TIERS, RACE_PRIZES, rewardFor };
