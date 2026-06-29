const mongoose = require('mongoose');

const statisticsSchema = new mongoose.Schema(
  {
    season: { type: String, required: true },
    scope: { type: String, enum: ['player', 'team', 'league'], required: true },

    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    runsScored: { type: Number, default: 0 },
    wicketsTaken: { type: Number, default: 0 },
    catchesTaken: { type: Number, default: 0 },

    // Chart-ready aggregates (Section 18)
    runRateByOver: { type: [Number], default: [] }, // Manhattan / run rate graph source
    partnershipData: { type: [{ pair: String, runs: Number }], default: [] },
    wicketTimeline: { type: [{ over: Number, player: String }], default: [] },

    matchesPlayed: { type: Number, default: 0 },
    matchesWon: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Statistics', statisticsSchema);
