const mongoose = require('mongoose');
require('dotenv').config();

const Team = require('../models/Team');
const Player = require('../models/Player');
const Stadium = require('../models/Stadium');
const teamsData = require('./teamsData');
const playersData = require('./playersData'); // legends-only roster, see playersData.js
const stadiumsData = require('./stadiumsData');
const { syncRealPlayers } = require('./importRealPlayers');

/**
 * Runs on every server boot (not just on an empty DB). Cheap and idempotent:
 * - Franchises, stadiums and the legends roster only insert once (left alone
 *   forever after, so in-game changes like budgets/results are never reset).
 * - The real-world current-player roster is synced from
 *   seed/data/players_source.json every time, via upsert-by-sourceId, so
 *   dropping in a bigger file later (e.g. growing from 480 to 600-700 players)
 *   just means restarting the server - no manual reseed needed. In-league
 *   state (squad, jersey number, training progress) is preserved across syncs.
 */
const seedIfEmpty = async () => {
  const teamCount = await Team.countDocuments();
  if (teamCount === 0) {
    await Team.insertMany(teamsData);
    console.log(`[SEED] Inserted ${teamsData.length} default franchises`);
  }

  const stadiumCount = await Stadium.countDocuments();
  if (stadiumCount === 0) {
    await Stadium.insertMany(stadiumsData);
    console.log(`[SEED] Inserted ${stadiumsData.length} stadiums`);
  }

  const legendOps = playersData.map((legend) => {
    const { development, currentRecord, auctionStatus, ...staticFields } = legend;
    return {
      updateOne: {
        filter: { fullName: legend.fullName, era: 'legend' },
        update: {
          $set: staticFields,
          $setOnInsert: {
            development: development || { form: 70, fitness: 90, confidence: 70, morale: 70, fatigue: 0 },
            currentRecord: currentRecord || { isUnsold: false },
            auctionStatus: auctionStatus || 'pending',
          },
        },
        upsert: true,
      },
    };
  });
  if (legendOps.length > 0) {
    const legendResult = await Player.bulkWrite(legendOps, { ordered: false });
    console.log(
      `[SEED] Legends synced (${legendResult.upsertedCount || 0} new, ${legendResult.modifiedCount || 0} refreshed, ${playersData.length} total)`
    );
  }

  try {
    await syncRealPlayers();
  } catch (err) {
    console.error('[SEED] Real-player sync failed (continuing without it):', err.message);
  }

  // --- Price cap migration ---
  // Enforce league rules: current players ≤ 2 Cr base, legends ≤ 6 Cr base.
  // Safe to run every boot (only touches documents that still exceed the cap).
  const MAX_CURRENT_BASE = 20_000_000;
  const MAX_LEGEND_BASE  = 60_000_000;
  const capCurrent = await Player.updateMany(
    { era: 'current', basePrice: { $gt: MAX_CURRENT_BASE } },
    [{ $set: { basePrice: MAX_CURRENT_BASE } }]
  );
  const capLegend = await Player.updateMany(
    { era: 'legend', basePrice: { $gt: MAX_LEGEND_BASE } },
    [{ $set: { basePrice: MAX_LEGEND_BASE } }]
  );
  if (capCurrent.modifiedCount > 0 || capLegend.modifiedCount > 0) {
    console.log(
      `[SEED] Price cap migration: fixed ${capCurrent.modifiedCount} current players, ${capLegend.modifiedCount} legends`
    );
  }
};

// Allow running directly: `npm run seed` - full reset, including real players.
if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/aipl');
      await Team.deleteMany({});
      await Player.deleteMany({});
      await Stadium.deleteMany({});
      await Team.insertMany(teamsData);
      await Stadium.insertMany(stadiumsData);
      await Player.insertMany(playersData);
      await syncRealPlayers();
      console.log('[SEED] Database reset and reseeded successfully.');
      process.exit(0);
    } catch (err) {
      console.error('[SEED] Failed:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = seedIfEmpty;
