const mongoose = require('mongoose');

/* ---------- Sub-schemas ---------- */

const battingAttrSchema = new mongoose.Schema(
  {
    technique: { type: Number, min: 1, max: 99, default: 50 },
    timing: { type: Number, min: 1, max: 99, default: 50 },
    power: { type: Number, min: 1, max: 99, default: 50 },
    footwork: { type: Number, min: 1, max: 99, default: 50 },
    spinAbility: { type: Number, min: 1, max: 99, default: 50 },
    paceAbility: { type: Number, min: 1, max: 99, default: 50 },
    finishing: { type: Number, min: 1, max: 99, default: 50 },
    pressureHandling: { type: Number, min: 1, max: 99, default: 50 },
  },
  { _id: false }
);

const bowlingAttrSchema = new mongoose.Schema(
  {
    accuracy: { type: Number, min: 1, max: 99, default: 50 },
    swing: { type: Number, min: 1, max: 99, default: 50 },
    seam: { type: Number, min: 1, max: 99, default: 50 },
    variations: { type: Number, min: 1, max: 99, default: 50 },
    yorker: { type: Number, min: 1, max: 99, default: 50 },
    bouncer: { type: Number, min: 1, max: 99, default: 50 },
    deathBowling: { type: Number, min: 1, max: 99, default: 50 },
  },
  { _id: false }
);

const fieldingAttrSchema = new mongoose.Schema(
  {
    catching: { type: Number, min: 1, max: 99, default: 50 },
    throwing: { type: Number, min: 1, max: 99, default: 50 },
    reflexes: { type: Number, min: 1, max: 99, default: 50 },
    athleticism: { type: Number, min: 1, max: 99, default: 50 },
  },
  { _id: false }
);

const mentalAttrSchema = new mongoose.Schema(
  {
    leadership: { type: Number, min: 1, max: 99, default: 50 },
    consistency: { type: Number, min: 1, max: 99, default: 50 },
    aggression: { type: Number, min: 1, max: 99, default: 50 },
    temperament: { type: Number, min: 1, max: 99, default: 50 },
  },
  { _id: false }
);

const STRENGTH_TAGS = ['Pace', 'Spin', 'Powerplay', 'Death Overs', 'Short Ball', 'Yorkers', 'Swing', 'Leg Spin', 'Left Arm Pace', 'Pressure Situations'];
const WEAKNESS_TAGS = ['Swing', 'Left Arm Pace', 'Leg Spin', 'Pressure Situations', 'Short Ball', 'Spin', 'Pace', 'Death Overs', 'Yorkers', 'Powerplay'];

const careerTimelineEntrySchema = new mongoose.Schema(
  {
    season: { type: String, required: true },
    team: { type: String },
    matches: { type: Number, default: 0 },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    note: { type: String },
  },
  { _id: false }
);

const statsBlockSchema = new mongoose.Schema(
  {
    matches: { type: Number, default: 0 },
    innings: { type: Number, default: 0 },
    runs: { type: Number, default: 0 },
    highScore: { type: Number, default: 0 },
    average: { type: Number, default: 0 },
    strikeRate: { type: Number, default: 0 },
    hundreds: { type: Number, default: 0 },
    fifties: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    bestBowling: { type: String, default: '' },
    economy: { type: Number, default: 0 },
    bowlingAverage: { type: Number, default: 0 },
    catches: { type: Number, default: 0 },
    stumpings: { type: Number, default: 0 },
  },
  { _id: false }
);

/* ---------- Main Player schema ---------- */

const playerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    sourceId: { type: Number, default: null, index: true, unique: true, sparse: true },
    nationality: { type: String, required: true },
    role: {
      type: String,
      enum: ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper-Batter'],
      required: true,
    },
    battingStyle: { type: String, default: 'Right-hand bat' },
    bowlingStyle: { type: String, default: 'N/A' },
    age: { type: Number, required: true },
    dateOfBirth: { type: Date },
    photoUrl: { type: String, default: '' },

    // --- Dual Database Architecture (Section 6) ---
    originalRecord: {
      originalFranchise: { type: String }, // e.g. "RCB" for Virat Kohli
      originalDraftTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
      careerHistory: { type: [careerTimelineEntrySchema], default: [] },
    },
    currentRecord: {
      currentFranchise: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
      currentContractValue: { type: Number, default: 0 },
      contractSeasons: { type: Number, default: 1 },
      lastAuctionPrice: { type: Number, default: 0 },
      seasonInfo: { type: String, default: '' }, // e.g. "2026 Season"
      isRetainedPlayer: { type: Boolean, default: false },
      isUnsold: { type: Boolean, default: false },
    },

    // --- Statistics (Section 7) ---
    careerStats: { type: statsBlockSchema, default: () => ({}) },
    iplStats: { type: statsBlockSchema, default: () => ({}) },
    achievements: { type: [String], default: [] },
    personalityTraits: { type: [String], default: [] },

    // --- Attributes (Section 8) ---
    attributes: {
      batting: { type: battingAttrSchema, default: () => ({}) },
      bowling: { type: bowlingAttrSchema, default: () => ({}) },
      fielding: { type: fieldingAttrSchema, default: () => ({}) },
      mental: { type: mentalAttrSchema, default: () => ({}) },
    },
    overallRating: { type: Number, min: 1, max: 99, default: 50 },

    // --- Strengths & Weaknesses (Section 9) ---
    strengths: { type: [String], enum: STRENGTH_TAGS, default: [] },
    weaknesses: { type: [String], enum: WEAKNESS_TAGS, default: [] },

    // --- Legends & All-Stars System (Section 10) ---
    era: { type: String, enum: ['current', 'legend'], default: 'current' },
    isRetiredFromRealLife: { type: Boolean, default: false },
    primeYear: { type: String, default: '' }, // e.g. "2011 Prime" for Yuvraj Singh

    // --- Career System (Section 11) ---
    careerTimeline: { type: [careerTimelineEntrySchema], default: [] },
    awards: { type: [String], default: [] },
    titles: { type: [String], default: [] },
    records: { type: [String], default: [] },

    // --- Auction (Section 12) ---
    basePrice: { type: Number, required: true, default: 2000000 },
    retentionPrice: { type: Number, default: 0 }, // what it costs the original-ish franchise to retain this player pre-auction
    jerseyNumber: { type: Number, default: null },
    auctionStatus: {
      type: String,
      enum: ['pending', 'in_auction', 'sold', 'unsold', 'retained'],
      default: 'pending',
    },

    // --- Player Development System (Section 19) ---
    development: {
      form: { type: Number, min: 0, max: 100, default: 70 },
      morale: { type: Number, min: 0, max: 100, default: 70 },
      fitness: { type: Number, min: 0, max: 100, default: 90 },
      confidence: { type: Number, min: 0, max: 100, default: 70 },
      fatigue: { type: Number, min: 0, max: 100, default: 0 },
    },

    // --- Aging & Retirement System (Section 20) ---
    isRetiredInGame: { type: Boolean, default: false },
    retirementSeason: { type: String, default: '' },
    inHallOfFame: { type: Boolean, default: false },

    // --- Youth Academy & Regen System (Section 21) ---
    isYouthProspect: { type: Boolean, default: false },
    isRegen: { type: Boolean, default: false },
    potential: { type: Number, min: 1, max: 99, default: 50 },
    scoutedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    isOverseas: { type: Boolean, default: false },
  },
  { timestamps: true }
);

playerSchema.index({ fullName: 1 });
playerSchema.index({ 'currentRecord.currentFranchise': 1 });
playerSchema.index({ era: 1, role: 1 });

playerSchema.statics.STRENGTH_TAGS = STRENGTH_TAGS;
playerSchema.statics.WEAKNESS_TAGS = WEAKNESS_TAGS;

module.exports = mongoose.model('Player', playerSchema);
