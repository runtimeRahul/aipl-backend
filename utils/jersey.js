const Player = require('../models/Player');

const assignJerseyNumber = async (teamId) => {
  const squad = await Player.find({ 'currentRecord.currentFranchise': teamId }).select('jerseyNumber');
  const taken = new Set(squad.map((p) => p.jerseyNumber).filter((n) => n !== null && n !== undefined));
  for (let n = 1; n <= 99; n += 1) {
    if (!taken.has(n)) return n;
  }
  return null; // squad somehow has all 99 numbers taken
};

module.exports = { assignJerseyNumber };
