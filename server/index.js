require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const cron = require('node-cron');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const goalRoutes = require('./routes/goals');
const friendRoutes = require('./routes/friends');
const reminderRoutes = require('./routes/reminders');
const visionRoutes = require('./routes/vision');
const leaderboardRoutes = require('./routes/leaderboard');
const { router: storeRoutes } = require('./routes/store');
const challengeRoutes = require('./routes/challenges');
const supportRoutes = require('./routes/support');
const reportRoutes = require('./routes/reports');
const communityRoutes = require('./routes/experts');
const mentorshipRoutes = require('./routes/mentorships');
const { router: paymentRoutes, webhook: bachsWebhook, reconcilePending } = require('./routes/payments');
const streakRoutes = require('./routes/streaks');
const { router: adminRoutes } = require('./routes/admin');
const adminDashboardRoutes = require('./routes/adminDashboard');
const analyticsRoutes = require('./routes/analytics');
const feedbackRoutes = require('./routes/feedback');
const pushRoutes = require('./routes/push');
const { backfillActivities, refreshAllStreaks } = require('./services/activity');
const { runMigrations } = require('./services/migrations');
const { sendDailyReminders } = require('./services/reminderService');

const app = express();
app.disable('x-powered-by'); // don't advertise the server framework
// CLIENT_URL lists the sites allowed to call the API (see utils/sites.js for the forgiving format).
const { allowedOrigins, isAllowedOrigin } = require('./utils/sites');
console.log(`🌐 Allowed sites: ${allowedOrigins().join(', ')}`);
app.use(cors({ origin: (origin, done) => done(null, !origin || isAllowedOrigin(origin)), credentials: true }));
// Bachs webhooks are verified against the exact raw body, so this route skips the JSON parser.
app.post('/api/payments/bachs/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => (mongoose.connection.readyState === 1 ? bachsWebhook(req, res) : res.status(503).json({ message: 'Database unavailable.' })));
app.use(express.json({ limit: '1mb' })); // room for a resized photo upload (profile or vision board)

app.get('/api/health', (req, res) => {
  const database = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.status(database === 'connected' ? 200 : 503).json({ status: database === 'connected' ? 'ok' : 'degraded', database, timestamp: new Date().toISOString() });
});

// Fail fast with a clear 503 while the database is unreachable, instead of letting
// queries buffer for 10s and surface as a generic "Server error".
app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  res.status(503).json({ message: 'We can’t reach the database right now. Please try again in a moment.' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/vision', visionRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/store', storeRoutes);
app.use('/api/challenges', challengeRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/mentorships', mentorshipRoutes);
app.use('/api/streaks', streakRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', adminDashboardRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/push', pushRoutes);

app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

// Malformed JSON and other unhandled errors return JSON instead of an HTML stack trace.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body.' });
  console.error('Unhandled error:', err);
  res.status(500).json({ message: 'Server error.' });
});

// Connect with retries: mongoose does not retry a failed *initial* connection on its own.
const RETRY_MS = 10000;
const explainConnectionError = error => {
  if (!process.env.MONGODB_URI) return 'MONGODB_URI is not set. Copy server/.env.example to server/.env and fill it in.';
  if (/whitelist|IP that isn't|ip access list/i.test(error.message)) {
    return 'Atlas rejected this machine\'s IP address. Add your current IP in Atlas → Security → Network Access, then this server will reconnect automatically.';
  }
  if (/authentication failed|bad auth/i.test(error.message)) return 'MongoDB username or password in MONGODB_URI is wrong.';
  if (/ENOTFOUND|querySrv|ECONNREFUSED/i.test(error.message)) return 'Could not reach the MongoDB host. Check your internet connection and the host in MONGODB_URI.';
  return error.message;
};
let streakTimer = null;
const connectToDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    console.log('✅ MongoDB connected');
    runMigrations().catch(error => console.error('Migrations failed:', error.message));
    // Count existing check-ins and finished steps toward streaks and XP (idempotent).
    backfillActivities()
      .then(added => { if (added) console.log(`✅ Streak history backfilled (${added} activities)`); })
      .catch(error => console.error('Streak backfill failed:', error.message));
    // Keep stored streaks honest (missed days, and the fresh start every 1 January): now, then hourly.
    const syncStreaks = () => refreshAllStreaks()
      .then(changed => { if (changed) console.log(`🔥 Streaks refreshed (${changed} updated)`); })
      .catch(error => console.error('Streak refresh failed:', error.message));
    syncStreaks();
    if (!streakTimer) streakTimer = setInterval(syncStreaks, 60 * 60 * 1000);
  } catch (error) {
    console.error(`❌ MongoDB connection failed: ${explainConnectionError(error)}`);
    console.error(`   Retrying in ${RETRY_MS / 1000}s… (API requests return 503 until connected)`);
    setTimeout(connectToDatabase, RETRY_MS);
  }
};
let hasConnected = false;
mongoose.connection.on('connected', () => { hasConnected = true; });
mongoose.connection.on('disconnected', () => { if (hasConnected) console.warn('⚠️  MongoDB disconnected — mongoose will try to reconnect.'); });
mongoose.connection.on('reconnected', () => console.log('✅ MongoDB reconnected'));
connectToDatabase();

// Evaluate users' configured local reminder time once per minute (only while the DB is connected).
cron.schedule('* * * * *', async () => {
  if (mongoose.connection.readyState === 1) await sendDailyReminders();
});
// Confirm paid Community checkouts with Bachs every 2 minutes (backup for the webhook).
cron.schedule('*/2 * * * *', async () => {
  if (mongoose.connection.readyState === 1) await reconcilePending().catch(error => console.error('Payment reconcile error:', error.message));
});

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));

// Explain port conflicts instead of crashing with an unhandled 'error' event.
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use — another server (maybe a previous \`npm run dev\`) is still running.`);
    console.error(`   Find it with:  lsof -nP -iTCP:${PORT} -sTCP:LISTEN   then stop it, or start on another port:  PORT=5001 npm start`);
    console.error('   (On macOS, the AirPlay Receiver can also hold port 5000: System Settings → General → AirDrop & Handoff.)');
    process.exit(1);
  }
  throw error;
});

// Close cleanly on Ctrl+C / nodemon restarts so the port is released immediately.
const shutdown = () => server.close(() => mongoose.connection.close(false).finally(() => process.exit(0)));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
