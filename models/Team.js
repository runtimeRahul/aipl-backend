const mongoose = require('mongoose');

const historicalRecordSchema = new mongoose.Schema(
  {
    season: { type: String, required: true }, // e.g. "2023"
    titleWon: { type: Boolean, default: false },
    finalStanding: { type: String }, // e.g. "Champions", "Runner-up", "4th"
    matchesPlayed: { type: Number, default: 0 },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    shortName: { type: String, trim: true, maxlength: 4 }, // e.g. MI, CSK
    logoUrl: { type: String, default: '' }, // data URL (upload) or generated SVG data URL
    logoSource: {
      type: String,
      enum: ['preset', 'generated', 'uploaded', 'none'],
      default: 'none',
    },
    logoPresetId: { type: String, default: '' }, // which crest from the preset cluster, if used
    logoKeywords: { type: String, default: '' }, // keywords used to deterministically generate a crest

    // Dynamic Team Theming (Section 5)
    primaryColor: { type: String, required: true, default: '#1E3A8A' },
    secondaryColor: { type: String, required: true, default: '#FACC15' },

    homeCity: { type: String, required: true },
    homeState: { type: String, default: '' },
    homeStadium: { type: String, required: true },
    stadiumId: { type: mongoose.Schema.Types.ObjectId, ref: 'Stadium', default: null },

    jerseyDesign: { type: String, default: 'classic' }, // classic | striped | gradient | custom
    sponsor: { type: String, default: '' },

    staff: {
      headCoach: { type: String, default: '' },
      battingCoach: { type: String, default: '' },
      bowlingCoach: { type: String, default: '' },
      fieldingCoach: { type: String, default: '' },
      physio: { type: String, default: '' },
    },

    budget: { type: Number, required: true, default: 1000000000 }, // in currency units (purse)
    budgetSpent: { type: Number, default: 0 },

    // Existing franchise vs user-made franchise (Section 4)
    isCustom: { type: Boolean, default: false },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    historicalRecords: { type: [historicalRecordSchema], default: [] },

    // Franchise Legacy System (Section 24)
    championships: { type: Number, default: 0 },
    retiredJerseys: [{ type: String }],
    winPercentage: { type: Number, default: 0 },
    dynastyRank: { type: Number, default: 0 },

    isActive: { type: Boolean, default: true },

    // --- Tactical System (Section 15) ---
    tactics: {
      playingXI: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }], default: [] },
      battingOrder: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Player' }], default: [] },
      fieldStrategy: {
        type: String,
        enum: ['aggressive', 'balanced', 'defensive'],
        default: 'balanced',
      },
    },
  },
  { timestamps: true }
);

teamSchema.virtual('budgetRemaining').get(function () {
  return this.budget - this.budgetSpent;
});
teamSchema.set('toJSON', { virtuals: true });
teamSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Team', teamSchema);
