const mongoose = require('mongoose');

const trainingSchema = new mongoose.Schema(
  {
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    season: { type: String, required: true },

    focusArea: {
      type: String,
      enum: ['batting', 'bowling', 'fielding', 'fitness', 'mental'],
      required: true,
    },
    specificAttribute: { type: String, default: '' }, // e.g. "yorker", "footwork"
    intensity: { type: String, enum: ['light', 'normal', 'intense'], default: 'normal' },

    attributeBefore: { type: Number, default: 0 },
    attributeAfter: { type: Number, default: 0 },
    fatigueImpact: { type: Number, default: 0 },
    injuryRiskTriggered: { type: Boolean, default: false },

    automationMode: {
      type: String,
      enum: ['manual', 'assisted', 'fully_automatic'],
      default: 'manual',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Training', trainingSchema);
