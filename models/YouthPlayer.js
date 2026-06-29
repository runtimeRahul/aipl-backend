const mongoose = require('mongoose');

const youthPlayerSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    nationality: { type: String, required: true },
    role: {
      type: String,
      enum: ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper-Batter'],
      required: true,
    },
    age: { type: Number, default: 17 },

    potential: { type: Number, min: 1, max: 99, required: true },
    currentAbility: { type: Number, min: 1, max: 99, required: true },

    discoveredVia: {
      type: String,
      enum: ['youth_academy', 'local_talent_search', 'wonderkid_event', 'regenerated'],
      default: 'youth_academy',
    },
    discoveredByTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    season: { type: String, required: true },

    isSigned: { type: Boolean, default: false },
    promotedToMainRoster: { type: Boolean, default: false },
    promotedPlayerRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', default: null },

    scoutingNotes: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('YouthPlayer', youthPlayerSchema);
