const Team = require('../models/Team');
const Player = require('../models/Player');
const User = require('../models/User');
const Stadium = require('../models/Stadium');
const { assignJerseyNumber } = require('../utils/jersey');

const MAX_FRANCHISES = 10;
const MAX_LOGO_DATA_URL_LENGTH = 700000; // ~500KB binary, generous for a small crest/upload
const MAX_RETENTIONS = 4;
const MAX_EXPANSION_PICKS = 3;

// GET /api/teams
const getTeams = async (req, res) => {
  const teams = await Team.find({ isActive: true }).sort({ isCustom: 1, name: 1 });
  return res.json({ count: teams.length, teams, maxFranchises: MAX_FRANCHISES });
};

// GET /api/teams/:id
const getTeamById = async (req, res) => {
  const team = await Team.findById(req.params.id);
  if (!team) return res.status(404).json({ message: 'Team not found' });

  const squad = await Player.find({ 'currentRecord.currentFranchise': team._id })
    .select(
      'fullName role overallRating nationality isOverseas attributes development jerseyNumber currentRecord.lastAuctionPrice currentRecord.isRetainedPlayer basePrice retentionPrice'
    )
    .sort({ jerseyNumber: 1 });

  return res.json({ team, squad, squadSize: squad.length });
};

const releasePlayersFromTeam = async (teamId) => {
  await Player.updateMany(
    { 'currentRecord.currentFranchise': teamId },
    {
      $set: {
        'currentRecord.currentFranchise': null,
        'currentRecord.isUnsold': true,
        'currentRecord.isRetainedPlayer': false,
        'currentRecord.lastAuctionPrice': 0,
        jerseyNumber: null,
        auctionStatus: 'unsold',
      },
    }
  );
  await User.updateMany({ managedTeam: teamId }, { managedTeam: null });
};

// POST /api/teams  (custom franchise creation - Section 4, now with logo/stadium/sponsor/staff + 10-team cap)
const createTeam = async (req, res) => {
  try {
    const {
      name,
      shortName,
      homeCity,
      homeState,
      homeStadium,
      stadiumId,
      jerseyDesign,
      primaryColor,
      secondaryColor,
      budget,
      sponsor,
      staff,
      logoUrl,
      logoSource,
      logoPresetId,
      logoKeywords,
      replaceTeamId,
    } = req.body;

    if (!name || !homeCity || !homeStadium || !primaryColor || !secondaryColor) {
      return res.status(400).json({
        message: 'name, homeCity, homeStadium, primaryColor and secondaryColor are required',
      });
    }

    if (logoUrl && logoUrl.length > MAX_LOGO_DATA_URL_LENGTH) {
      return res.status(400).json({ message: 'That logo image is too large. Please use a smaller image.' });
    }

    const existingName = await Team.findOne({ name });
    if (existingName) return res.status(409).json({ message: 'A franchise with that name already exists' });

    // --- 10-franchise league cap ---
    const activeCount = await Team.countDocuments({ isActive: true });
    if (activeCount >= MAX_FRANCHISES && !replaceTeamId) {
      const current = await Team.find({ isActive: true }).select('name isCustom owner').sort({ name: 1 });
      return res.status(409).json({
        atCapacity: true,
        message: `The league is full (${MAX_FRANCHISES}/${MAX_FRANCHISES} franchises). Choose a franchise to replace.`,
        teams: current,
      });
    }

    if (replaceTeamId) {
      const target = await Team.findById(replaceTeamId);
      if (!target) return res.status(404).json({ message: 'Franchise to replace was not found' });

      const isOwnCustomTeam = target.isCustom && req.user && String(target.owner) === String(req.user._id);
      const isFoundingTeam = !target.isCustom;
      if (!isOwnCustomTeam && !isFoundingTeam) {
        return res.status(403).json({
          message: 'You can only replace a founding franchise or a custom franchise you own.',
        });
      }

      await releasePlayersFromTeam(target._id);
      await target.deleteOne();
    }

    // --- Stadium availability check ---
    if (stadiumId) {
      const stadium = await Stadium.findById(stadiumId);
      if (!stadium) return res.status(404).json({ message: 'Selected stadium was not found' });
      const clash = await Team.findOne({ isActive: true, homeStadium: stadium.name });
      if (clash) {
        return res.status(409).json({
          message: `${stadium.name} is already ${clash.name}'s home ground. Pick a different stadium.`,
        });
      }
    }

    const team = await Team.create({
      name,
      shortName: shortName || name.slice(0, 3).toUpperCase(),
      logoUrl: logoUrl || '',
      logoSource: logoSource || 'none',
      logoPresetId: logoPresetId || '',
      logoKeywords: logoKeywords || '',
      homeCity,
      homeState,
      homeStadium,
      stadiumId: stadiumId || null,
      jerseyDesign: jerseyDesign || 'classic',
      sponsor: sponsor || '',
      staff: staff || {},
      primaryColor,
      secondaryColor,
      budget: budget || 1000000000,
      isCustom: true,
      owner: req.user ? req.user._id : null,
    });

    if (req.user) {
      req.user.managedTeam = team._id;
      await req.user.save();
    }

    return res.status(201).json({
      message: replaceTeamId
        ? 'Franchise replaced the previous one and joined the league'
        : 'Franchise created and automatically joined the league',
      team,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// PATCH /api/teams/:id
const updateTeam = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });

    const editableFields = [
      'logoUrl',
      'logoSource',
      'logoPresetId',
      'logoKeywords',
      'primaryColor',
      'secondaryColor',
      'homeStadium',
      'stadiumId',
      'jerseyDesign',
      'sponsor',
      'shortName',
    ];
    editableFields.forEach((field) => {
      if (req.body[field] !== undefined) team[field] = req.body[field];
    });
    if (req.body.staff) {
      team.staff = { ...team.staff?.toObject?.(), ...req.body.staff };
    }

    await team.save();
    return res.json({ message: 'Team updated', team });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// DELETE /api/teams/:id  - leave the league entirely (your own custom franchise, or admin)
const deleteTeam = async (req, res) => {
  const team = await Team.findById(req.params.id);
  if (!team) return res.status(404).json({ message: 'Team not found' });
  if (!team.isCustom) {
    return res.status(400).json({ message: 'Only custom franchises can be removed this way. To replace a founding franchise, create a new one and choose to replace it.' });
  }
  const isOwner = req.user && String(team.owner) === String(req.user._id);
  const isAdmin = req.user && req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ message: 'Only the franchise owner can remove it' });
  }

  await releasePlayersFromTeam(team._id);
  await team.deleteOne();
  return res.json({ message: 'Franchise removed from the league. Its players returned to the free agent pool.' });
};

// POST /api/teams/:id/retain  - pre-auction retention from the team's own existing squad
const retainPlayers = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });
    if (!req.user || String(req.user.managedTeam) !== String(team._id)) {
      return res.status(403).json({ message: 'Only this franchise\'s manager can set retentions' });
    }

    const { playerIds } = req.body;
    if (!Array.isArray(playerIds) || playerIds.length === 0) {
      return res.status(400).json({ message: 'playerIds is required' });
    }
    if (playerIds.length > MAX_RETENTIONS) {
      return res.status(400).json({ message: `You can retain at most ${MAX_RETENTIONS} players` });
    }

    const players = await Player.find({
      _id: { $in: playerIds },
      'currentRecord.currentFranchise': team._id,
    });
    if (players.length !== playerIds.length) {
      return res.status(400).json({ message: 'All retained players must currently be on this squad' });
    }

    const totalCost = players.reduce((sum, p) => sum + (p.retentionPrice || 0), 0);
    if (team.budget - team.budgetSpent < totalCost) {
      return res.status(400).json({ message: 'Insufficient purse remaining to retain these players' });
    }

    for (const player of players) {
      player.auctionStatus = 'retained';
      player.currentRecord.isRetainedPlayer = true;
      player.currentRecord.currentContractValue = player.retentionPrice;
      player.currentRecord.lastAuctionPrice = player.retentionPrice;
      // eslint-disable-next-line no-await-in-loop
      await player.save();
    }
    team.budgetSpent += totalCost;
    await team.save();

    return res.json({ message: `Retained ${players.length} player(s) for ₹${(totalCost / 10000000).toFixed(2)} Cr`, team, retained: players });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// POST /api/teams/:id/expansion-pick - for brand-new franchises with an empty squad:
// sign a few players from the currently-unretained/free-agent pool ahead of the next auction.
const expansionPick = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(404).json({ message: 'Team not found' });
    if (!req.user || String(req.user.managedTeam) !== String(team._id)) {
      return res.status(403).json({ message: 'Only this franchise\'s manager can make expansion picks' });
    }

    const squadSize = await Player.countDocuments({ 'currentRecord.currentFranchise': team._id });
    if (squadSize > 0) {
      return res.status(400).json({ message: 'Expansion picks are only available to franchises with an empty squad' });
    }

    const { playerIds } = req.body;
    if (!Array.isArray(playerIds) || playerIds.length === 0) {
      return res.status(400).json({ message: 'playerIds is required' });
    }
    if (playerIds.length > MAX_EXPANSION_PICKS) {
      return res.status(400).json({ message: `You can sign at most ${MAX_EXPANSION_PICKS} expansion picks` });
    }

    const players = await Player.find({
      _id: { $in: playerIds },
      'currentRecord.currentFranchise': null,
      auctionStatus: { $in: ['pending', 'unsold'] },
    });
    if (players.length !== playerIds.length) {
      return res.status(400).json({ message: 'All picks must come from the unretained free-agent pool' });
    }

    const totalCost = players.reduce((sum, p) => sum + (p.basePrice || 0), 0);
    if (team.budget - team.budgetSpent < totalCost) {
      return res.status(400).json({ message: 'Insufficient purse remaining for these expansion picks' });
    }

    for (const player of players) {
      player.currentRecord.currentFranchise = team._id;
      player.currentRecord.lastAuctionPrice = player.basePrice;
      player.currentRecord.currentContractValue = player.basePrice;
      player.currentRecord.isUnsold = false;
      player.auctionStatus = 'sold';
      // eslint-disable-next-line no-await-in-loop
      player.jerseyNumber = await assignJerseyNumber(team._id);
      // eslint-disable-next-line no-await-in-loop
      await player.save();
    }
    team.budgetSpent += totalCost;
    await team.save();

    return res.json({ message: `Signed ${players.length} expansion pick(s) for ₹${(totalCost / 10000000).toFixed(2)} Cr`, team, signed: players });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// GET /api/teams/:id/unretained-pool - convenience endpoint for the expansion-pick screen
const getUnretainedPool = async (req, res) => {
  const players = await Player.find({
    'currentRecord.currentFranchise': null,
    auctionStatus: { $in: ['pending', 'unsold'] },
  })
    .select('fullName role overallRating nationality isOverseas basePrice era')
    .sort({ overallRating: -1 })
    .limit(200);
  return res.json({ count: players.length, players });
};

module.exports = {
  getTeams,
  getTeamById,
  createTeam,
  updateTeam,
  deleteTeam,
  retainPlayers,
  expansionPick,
  getUnretainedPool,
  MAX_FRANCHISES,
};
