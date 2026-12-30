const mongoose = require('mongoose');
const User = require('../models/User');

/* One-time data changes, each recorded in the "migrations" collection so it runs once per database. */
const MIGRATIONS = [
  {
    id: '2026-12-accent-lime-to-lavender',
    // Lavender replaced lime as the default colour; accounts still on the old default move to the new one.
    run: async () => (await User.updateMany({ accent: 'lime' }, { $set: { accent: 'lavender' } })).modifiedCount
  },
  {
    id: '2026-12-accent-lavender-to-lime',
    // Lime is the default again; accounts on Lavender (the short-lived default) move back to lime.
    run: async () => (await User.updateMany({ accent: 'lavender' }, { $set: { accent: 'lime' } })).modifiedCount
  }
];

const runMigrations = async () => {
  const done = mongoose.connection.collection('migrations');
  for (const migration of MIGRATIONS) {
    // Claim it first, so two servers starting at once can't both run it.
    // eslint-disable-next-line no-await-in-loop
    const claim = await done.updateOne({ _id: migration.id }, { $setOnInsert: { startedAt: new Date() } }, { upsert: true });
    if (!claim.upsertedCount) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      const changed = await migration.run();
      // eslint-disable-next-line no-await-in-loop
      await done.updateOne({ _id: migration.id }, { $set: { finishedAt: new Date(), changed } });
      console.log(`✅ Migration ${migration.id}: ${changed} updated`);
    } catch (error) {
      // eslint-disable-next-line no-await-in-loop
      await done.deleteOne({ _id: migration.id }); // let it try again next start
      console.error(`Migration ${migration.id} failed:`, error.message);
    }
  }
};

module.exports = { runMigrations };
