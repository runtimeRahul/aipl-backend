const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema(
  {
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    bowler: { type: mongoose.Schema.Types.ObjectId, ref: 'Player' },
    batsman: { type: mongoose.Schema.Types.ObjectId, ref: 'Player' },
    runs: { type: Number, default: 0 },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: '' }, // bowled, caught, lbw, run-out, etc.
    isWide: { type: Boolean, default: false },
    isNoBall: { type: Boolean, default: false },
    isBoundary: { type: Boolean, default: false },
    isSix: { type: Boolean, default: false },
    commentary: { type: String, default: '' },
    pitchMapX: { type: Number, default: 0 },
    pitchMapY: { type: Number, default: 0 },
    wagonWheelAngle: { type: Number, default: 0 },
  },
  { _id: false }
);

const battingCardEntrySchema = new mongoose.Schema(
  {
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
    dismissal: { type: String, default: '' }, // e.g. "b. Bumrah", "c. Kohli b. Shami", "run out"
    battingPosition: { type: Number, default: 0 },
  },
  { _id: false }
);

const bowlingCardEntrySchema = new mongoose.Schema(
  {
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    overs: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    economy: { type: Number, default: 0 },
  },
  { _id: false }
);

const inningsSchema = new mongoose.Schema(
  {
    battingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
    bowlingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
    totalRuns: { type: Number, default: 0 },
    totalWickets: { type: Number, default: 0 },
    oversBowled: { type: Number, default: 0 },
    deliveries: { type: [deliverySchema], default: [] },
    extras: { type: Number, default: 0 },
    battingCard: { type: [battingCardEntrySchema], default: [] },
    bowlingCard: { type: [bowlingCardEntrySchema], default: [] },
    oversSummary: { type: [Number], default: [] }, // runs scored in each completed over, for a quick run-rate graph
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    season: { type: String, required: true },
    homeTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    awayTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    venue: { type: String, default: '' },

    simulationMode: {
      type: String,
      enum: ['ball_by_ball', 'over_by_over', 'instant'],
      default: 'instant',
    },
    status: {
      type: String,
      enum: ['scheduled', 'in_progress', 'completed'],
      default: 'scheduled',
    },

    innings: { type: [inningsSchema], default: [] },

    winner: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    resultSummary: { type: String, default: '' },
    isUserSpectating: { type: Boolean, default: false },

    manOfTheMatch: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Match', matchSchema);
