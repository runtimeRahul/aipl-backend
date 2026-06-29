const Stadium = require('../models/Stadium');
const Team = require('../models/Team');

// GET /api/stadiums - every stadium, flagged with whether it's currently a team's home ground
const getStadiums = async (req, res) => {
  const stadiums = await Stadium.find().sort({ state: 1, city: 1 });
  const teamsInUse = await Team.find({ isActive: true }).select('homeStadium name');
  const inUseNames = new Set(teamsInUse.map((t) => t.homeStadium));

  const withAvailability = stadiums.map((s) => ({
    ...s.toObject(),
    isInUse: inUseNames.has(s.name),
    usedBy: teamsInUse.find((t) => t.homeStadium === s.name)?.name || null,
  }));

  return res.json({ stadiums: withAvailability });
};

module.exports = { getStadiums };
