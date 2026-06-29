const mongoose = require('mongoose');

const bidSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    amount: { type: Number, required: true },
    isAutoBid: { type: Boolean, default: false },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const auctionLotSchema = new mongoose.Schema(
  {
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    basePrice: { type: Number, required: true },
    currentPrice: { type: Number, required: true },
    bidHistory: { type: [bidSchema], default: [] },
    leadingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'sold', 'unsold'],
      default: 'upcoming',
    },
    soldTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    soldPrice: { type: Number, default: 0 },
    order: { type: Number, required: true },
  },
  { timestamps: true }
);

const auctionSchema = new mongoose.Schema(
  {
    season: { type: String, required: true },
    name: { type: String, default: 'Mega Auction' },
    status: {
      type: String,
      enum: ['scheduled', 'in_progress', 'completed'],
      default: 'scheduled',
    },
    participatingTeams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
    lots: { type: [auctionLotSchema], default: [] },
    currentLotIndex: { type: Number, default: 0 },
    overseasLimitPerSquad: { type: Number, default: 8 },
    squadSizeLimit: { type: Number, default: 25 },
    squadSizeMin: { type: Number, default: 18 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Auction', auctionSchema);
