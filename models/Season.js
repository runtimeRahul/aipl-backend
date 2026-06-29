const mongoose = require('mongoose');

const standingSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    played: { type: Number, default: 0 },
    won: { type: Number, default: 0 },
    lost: { type: Number, default: 0 },
    tied: { type: Number, default: 0 },
    points: { type: Number, default: 0 },
    netRunRate: { type: Number, default: 0 },
  },
  { _id: false }
);

const seasonSchema = new mongoose.Schema(
  {
    year: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['upcoming', 'auction_phase', 'league_phase', 'playoffs', 'completed'],
      default: 'upcoming',
    },
    standings: { type: [standingSchema], default: [] },
    champion: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    runnerUp: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', default: null },
    matches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Match' }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Season', seasonSchema);
