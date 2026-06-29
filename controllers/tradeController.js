const Trade = require('../models/Trade');
const Team = require('../models/Team');
const Player = require('../models/Player');

const TRADE_POPULATE = [
  { path: 'proposingTeam', select: 'name shortName primaryColor secondaryColor logoUrl' },
  { path: 'receivingTeam', select: 'name shortName primaryColor secondaryColor logoUrl' },
  { path: 'offeredPlayers', select: 'fullName role overallRating jerseyNumber' },
  { path: 'requestedPlayers', select: 'fullName role overallRating jerseyNumber' },
];

// POST /api/trades
const proposeTrade = async (req, res) => {
  try {
    const { receivingTeamId, offeredPlayers = [], requestedPlayers = [], cashFromProposer = 0, cashFromReceiver = 0, message = '' } = req.body;
    const proposingTeamId = req.user.managedTeam;
    if (!proposingTeamId) {
      return res.status(400).json({ message: 'You need to be managing a franchise to propose a trade' });
    }
    if (String(proposingTeamId) === String(receivingTeamId)) {
      return res.status(400).json({ message: 'Choose a different franchise to trade with' });
    }
    if (offeredPlayers.length === 0 && requestedPlayers.length === 0 && !cashFromProposer && !cashFromReceiver) {
      return res.status(400).json({ message: 'A trade needs at least one player or cash amount on either side' });
    }

    const receivingTeam = await Team.findById(receivingTeamId);
    if (!receivingTeam) return res.status(404).json({ message: 'Receiving franchise not found' });

    const ownedOffered = await Player.countDocuments({
      _id: { $in: offeredPlayers },
      'currentRecord.currentFranchise': proposingTeamId,
    });
    if (ownedOffered !== offeredPlayers.length) {
      return res.status(400).json({ message: 'You can only offer players currently on your own squad' });
    }
    const ownedRequested = await Player.countDocuments({
      _id: { $in: requestedPlayers },
      'currentRecord.currentFranchise': receivingTeamId,
    });
    if (ownedRequested !== requestedPlayers.length) {
      return res.status(400).json({ message: 'Requested players must currently be on the other squad' });
    }

    const trade = await Trade.create({
      proposingTeam: proposingTeamId,
      receivingTeam: receivingTeamId,
      offeredPlayers,
      requestedPlayers,
      cashFromProposer,
      cashFromReceiver,
      message,
    });

    const populated = await Trade.findById(trade._id).populate(TRADE_POPULATE);
    return res.status(201).json({ message: 'Trade proposed', trade: populated });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// GET /api/trades?team=<teamId>
const getTrades = async (req, res) => {
  const teamId = req.query.team || req.user?.managedTeam;
  if (!teamId) return res.status(400).json({ message: 'team query param (or a managed franchise) is required' });

  const trades = await Trade.find({
    $or: [{ proposingTeam: teamId }, { receivingTeam: teamId }],
  })
    .sort({ createdAt: -1 })
    .populate(TRADE_POPULATE);

  return res.json({ count: trades.length, trades });
};

const swapOwnership = async (trade) => {
  const { proposingTeam, receivingTeam, offeredPlayers, requestedPlayers, cashFromProposer, cashFromReceiver } = trade;

  await Player.updateMany(
    { _id: { $in: offeredPlayers } },
    { $set: { 'currentRecord.currentFranchise': receivingTeam, jerseyNumber: null } }
  );
  await Player.updateMany(
    { _id: { $in: requestedPlayers } },
    { $set: { 'currentRecord.currentFranchise': proposingTeam, jerseyNumber: null } }
  );

  if (cashFromProposer) {
    await Team.findByIdAndUpdate(proposingTeam, { $inc: { budgetSpent: cashFromProposer } });
    await Team.findByIdAndUpdate(receivingTeam, { $inc: { budgetSpent: -cashFromProposer } });
  }
  if (cashFromReceiver) {
    await Team.findByIdAndUpdate(receivingTeam, { $inc: { budgetSpent: cashFromReceiver } });
    await Team.findByIdAndUpdate(proposingTeam, { $inc: { budgetSpent: -cashFromReceiver } });
  }
};

// PATCH /api/trades/:id/accept
const acceptTrade = async (req, res) => {
  try {
    const trade = await Trade.findById(req.params.id);
    if (!trade) return res.status(404).json({ message: 'Trade not found' });
    if (trade.status !== 'pending') return res.status(400).json({ message: 'This trade is no longer pending' });
    if (String(trade.receivingTeam) !== String(req.user.managedTeam)) {
      return res.status(403).json({ message: 'Only the receiving franchise can accept this trade' });
    }

    await swapOwnership(trade);
    trade.status = 'accepted';
    await trade.save();

    const populated = await Trade.findById(trade._id).populate(TRADE_POPULATE);
    return res.json({ message: 'Trade accepted - squads updated', trade: populated });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// PATCH /api/trades/:id/reject
const rejectTrade = async (req, res) => {
  const trade = await Trade.findById(req.params.id);
  if (!trade) return res.status(404).json({ message: 'Trade not found' });
  if (String(trade.receivingTeam) !== String(req.user.managedTeam)) {
    return res.status(403).json({ message: 'Only the receiving franchise can reject this trade' });
  }
  trade.status = 'rejected';
  await trade.save();
  return res.json({ message: 'Trade rejected', trade });
};

// PATCH /api/trades/:id/cancel
const cancelTrade = async (req, res) => {
  const trade = await Trade.findById(req.params.id);
  if (!trade) return res.status(404).json({ message: 'Trade not found' });
  if (String(trade.proposingTeam) !== String(req.user.managedTeam)) {
    return res.status(403).json({ message: 'Only the proposing franchise can cancel this trade' });
  }
  if (trade.status !== 'pending') return res.status(400).json({ message: 'This trade is no longer pending' });
  trade.status = 'cancelled';
  await trade.save();
  return res.json({ message: 'Trade cancelled', trade });
};

module.exports = { proposeTrade, getTrades, acceptTrade, rejectTrade, cancelTrade };
