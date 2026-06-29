const Player = require('../models/Player');

// GET /api/players?era=current|legend&role=&team=&search=&nationality=
const getPlayers = async (req, res) => {
  const { era, role, team, search, nationality, unsignedOnly } = req.query;
  const filter = {};

  if (era) filter.era = era;
  if (role) filter.role = role;
  if (nationality) filter.nationality = nationality;
  if (team) filter['currentRecord.currentFranchise'] = team;
  if (unsignedOnly === 'true') filter['currentRecord.currentFranchise'] = null;
  if (search) filter.fullName = { $regex: search, $options: 'i' };

  const players = await Player.find(filter)
    .select(
      'fullName nationality role age overallRating era primeYear strengths weaknesses currentRecord.currentFranchise currentRecord.lastAuctionPrice basePrice isOverseas photoUrl'
    )
    .limit(500)
    .sort({ overallRating: -1 });

  return res.json({ count: players.length, players });
};

// GET /api/players/:id
const getPlayerById = async (req, res) => {
  const player = await Player.findById(req.params.id)
    .populate('currentRecord.currentFranchise', 'name shortName primaryColor secondaryColor logoUrl')
    .populate('originalRecord.originalDraftTeam', 'name shortName');

  if (!player) return res.status(404).json({ message: 'Player not found' });
  return res.json({ player });
};

// POST /api/players (admin/seed use)
const createPlayer = async (req, res) => {
  try {
    const player = await Player.create(req.body);
    return res.status(201).json({ player });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
};

// PATCH /api/players/:id
const updatePlayer = async (req, res) => {
  try {
    const player = await Player.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!player) return res.status(404).json({ message: 'Player not found' });
    return res.json({ player });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
};

// GET /api/players/meta/tags - strength/weakness vocab for forms
const getTagVocabulary = async (req, res) => {
  return res.json({
    strengths: Player.STRENGTH_TAGS,
    weaknesses: Player.WEAKNESS_TAGS,
    roles: ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper-Batter'],
  });
};

module.exports = { getPlayers, getPlayerById, createPlayer, updatePlayer, getTagVocabulary };
