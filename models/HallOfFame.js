const mongoose = require('mongoose');

const hallOfFameSchema = new mongoose.Schema(
  {
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null }, // franchise legend tied to
    inductedSeason: { type: String, required: true },
    careerSummary: { type: String, default: '' },
    careerHighlights: { type: [String], default: [] },
    finalCareerStats: {
      matches: { type: Number, default: 0 },
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
    },
    isFranchiseLegend: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('HallOfFame', hallOfFameSchema);
