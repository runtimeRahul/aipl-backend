const mongoose = require('mongoose');

const tradeSchema = new mongoose.Schema(
  {
    proposingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    receivingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },

    offeredPlayers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],
    requestedPlayers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }],

    cashFromProposer: { type: Number, default: 0 },
    cashFromReceiver: { type: Number, default: 0 },

    message: { type: String, default: '' },

    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled'],
      default: 'pending',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Trade', tradeSchema);
