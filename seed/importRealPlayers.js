const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config();

const Player = require('../models/Player');

const SOURCE_PATH = path.join(__dirname, 'data', 'players_source.json');

const ROLE_MAP = {
  WK: 'Wicketkeeper-Batter',
  BOWLER: 'Bowler',
  ALL_ROUNDER: 'All-Rounder',
  BATTER: 'Batter',
};

const clamp = (v, min = 1, max = 99) => Math.max(min, Math.min(max, Math.round(v)));
const croresToRupees = (cr) => Math.round((cr || 0) * 10000000);

// Hard price caps as per league rules
const MAX_CURRENT_BASE_PRICE = 20_000_000;   // 2 Cr for current players
const MAX_CURRENT_RETENTION_PRICE = 30_000_000; // 3 Cr retention cap for current players

const capPrice = (val, max) => Math.min(val, max);

/**
 * The source file gives one composite rating per discipline (batting, bowling,
 * fielding, plus powerplay/finishing/deathBowling/spin/pace/experience/form).
 * We spread those across our richer attribute tree with role-aware heuristics
 * rather than just copying the same number into every sub-attribute.
 */
const transformPlayer = (raw) => {
  const isPaceBowler = (raw.pace || 0) >= (raw.spin || 0);
  const role = ROLE_MAP[raw.role] || 'Batter';

  const batting = {
    technique: clamp(raw.batting),
    timing: clamp(raw.batting * 0.85 + raw.powerplay * 0.15),
    power: clamp(raw.batting * 0.6 + raw.finishing * 0.4),
    footwork: clamp(raw.batting * 0.9),
    spinAbility: clamp(raw.batting),
    paceAbility: clamp(raw.batting),
    finishing: clamp(raw.finishing || raw.batting * 0.7),
    pressureHandling: clamp((raw.experience || 60) * 0.5 + (raw.form || 60) * 0.5),
  };

  const bowling = {
    accuracy: clamp(raw.bowling),
    swing: clamp(isPaceBowler ? raw.pace : raw.pace * 0.4),
    seam: clamp(isPaceBowler ? raw.pace * 0.9 : raw.pace * 0.3),
    variations: clamp(isPaceBowler ? raw.spin * 0.5 : raw.spin),
    yorker: clamp(isPaceBowler ? (raw.pace + (raw.deathBowling || 0)) / 2 : (raw.deathBowling || 0) * 0.5),
    bouncer: clamp(isPaceBowler ? raw.pace : raw.pace * 0.5),
    deathBowling: clamp(raw.deathBowling || 1),
  };

  const fielding = {
    catching: clamp(raw.fielding),
    throwing: clamp(raw.fielding),
    reflexes: clamp(raw.fielding * 0.9),
    athleticism: clamp((raw.fielding + (raw.form || 60)) / 2),
  };

  const mental = {
    leadership: clamp((raw.experience || 60) * 0.6 + (raw.form || 60) * 0.4),
    consistency: clamp(raw.form || 65),
    aggression: clamp(((raw.powerplay || 50) + (raw.deathBowling || raw.finishing || 50)) / 2),
    temperament: clamp(raw.experience || 65),
  };

  const strengths = [];
  const weaknesses = [];
  if (isPaceBowler && raw.pace >= 85) strengths.push('Pace');
  if (!isPaceBowler && raw.spin >= 85) strengths.push('Spin');
  if ((raw.powerplay || 0) >= 85) strengths.push('Powerplay');
  if ((raw.deathBowling || 0) >= 85 || (raw.finishing || 0) >= 90) strengths.push('Death Overs');
  if ((raw.form || 70) < 55) weaknesses.push('Pressure Situations');

  // age-based synthetic fitness since the source file has no fitness stat
  const fitness = clamp(100 - Math.max(0, (raw.age || 26) - 30) * 1.3, 60, 99);

  return {
    sourceId: raw.id,
    fullName: raw.name,
    nationality: raw.overseas ? 'Overseas' : 'India',
    role,
    age: raw.age,
    isOverseas: !!raw.overseas,
    overallRating: clamp(raw.rating, 1, 99),
    basePrice: capPrice(croresToRupees(raw.basePrice), MAX_CURRENT_BASE_PRICE),
    retentionPrice: capPrice(croresToRupees(raw.retentionPrice), MAX_CURRENT_RETENTION_PRICE),
    era: 'current',
    attributes: { batting, bowling, fielding, mental },
    strengths,
    weaknesses,
    'originalRecord.originalFranchise': raw.team,
    developmentSeed: {
      form: clamp(raw.form || 70, 0, 100),
      fitness,
      confidence: clamp(raw.form || 70, 0, 100),
      morale: 70,
      fatigue: 0,
    },
  };
};

/**
 * Upserts every player from the source file. Static/derived fields (ratings,
 * attributes, base price) are always refreshed from the file. In-league state
 * (current franchise, jersey number, development over time) is only set on
 * first insert (`$setOnInsert`) so re-running this after the league has
 * progressed never resets anyone's squad, contract, or training progress.
 */
const syncRealPlayers = async () => {
  if (!fs.existsSync(SOURCE_PATH)) {
    console.log(`[IMPORT] No source file at ${SOURCE_PATH} - skipping real player sync.`);
    return { imported: 0, skipped: true };
  }

  const raw = JSON.parse(fs.readFileSync(SOURCE_PATH, 'utf-8'));
  if (!Array.isArray(raw) || raw.length === 0) {
    console.log('[IMPORT] Source file is empty or not an array - skipping.');
    return { imported: 0, skipped: true };
  }

  const ops = raw.map((entry) => {
    const doc = transformPlayer(entry);
    const { developmentSeed, ...staticFields } = doc;

    return {
      updateOne: {
        filter: { sourceId: doc.sourceId },
        update: {
          $set: staticFields,
          $setOnInsert: {
            development: developmentSeed,
            currentRecord: { isUnsold: false },
            auctionStatus: 'pending',
          },
        },
        upsert: true,
      },
    };
  });

  const result = await Player.bulkWrite(ops, { ordered: false });
  const imported = (result.upsertedCount || 0) + (result.modifiedCount || 0);
  console.log(
    `[IMPORT] Synced ${raw.length} players from source file (${result.upsertedCount || 0} new, ${result.modifiedCount || 0} refreshed).`
  );
  return { imported, total: raw.length, skipped: false };
};

// Allow running directly: `npm run import:players`
if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/aipl');
      const result = await syncRealPlayers();
      console.log('[IMPORT] Done.', result);
      process.exit(0);
    } catch (err) {
      console.error('[IMPORT] Failed:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = { syncRealPlayers, transformPlayer };
