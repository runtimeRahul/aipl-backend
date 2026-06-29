const Auction = require('../models/Auction');
const Player = require('../models/Player');
const Team = require('../models/Team');
const {
  getBidIncrement,
  validateBidEligibility,
  pickAiCounter,
  runAiBiddingWar,
  finalizeLot,
} = require('../utils/auctionEngine');

const LOT_POPULATE = [
  { path: 'lots.player' },
  { path: 'lots.leadingTeam', select: 'name shortName primaryColor secondaryColor' },
  { path: 'lots.soldTo', select: 'name shortName primaryColor secondaryColor' },
  { path: 'lots.bidHistory.team', select: 'name shortName primaryColor' },
  { path: 'participatingTeams', select: 'name shortName primaryColor secondaryColor budget budgetSpent' },
];

const summarize = (auction) => {
  const lots = auction.lots;
  const currentLot = lots[auction.currentLotIndex] || null;
  return {
    _id: auction._id,
    season: auction.season,
    name: auction.name,
    status: auction.status,
    currentLotIndex: auction.currentLotIndex,
    totalLots: lots.length,
    soldCount: lots.filter((l) => l.status === 'sold').length,
    unsoldCount: lots.filter((l) => l.status === 'unsold').length,
    participatingTeams: auction.participatingTeams,
    squadSizeLimit: auction.squadSizeLimit,
    squadSizeMin: auction.squadSizeMin,
    overseasLimitPerSquad: auction.overseasLimitPerSquad,
    currentLot,
  };
};

const requireManagedTeam = (req, res) => {
  if (!req.user.managedTeam) {
    res.status(400).json({ message: 'You need to be managing a franchise to take part in the auction' });
    return null;
  }
  return req.user.managedTeam;
};

// GET /api/auctions/current?season=2026
const getCurrentAuction = async (req, res) => {
  const season = req.query.season || '2026';
  const auction = await Auction.findOne({ season, status: { $in: ['scheduled', 'in_progress'] } })
    .sort({ createdAt: -1 })
    .populate(LOT_POPULATE);

  if (!auction) {
    return res.status(404).json({ message: `No active auction for season ${season} yet.` });
  }
  return res.json({ auction: summarize(auction) });
};

const MEGA_AUCTION_LOT_CAP = 110;
const MINI_AUCTION_LOT_CAP = 70;

/**
 * Builds a manageable lot list instead of dumping the whole player pool into one
 * auction. Mixes marquee names, a solid mid-tier, and a thinner slice of cheap/
 * uncapped fillers so the session stays varied without dragging through hundreds
 * of near-identical low-stakes lots. Anyone not picked this time stays "pending"
 * for a future auction.
 */
const curatePool = (pool, cap) => {
  if (pool.length <= cap) return pool;

  const byRating = [...pool].sort((a, b) => b.overallRating - a.overallRating);
  const marqueeCount = Math.round(cap * 0.25);
  const uncappedCount = Math.round(cap * 0.25);
  const midCount = cap - marqueeCount - uncappedCount;

  const marquee = byRating.slice(0, marqueeCount);
  const chosenIds = new Set(marquee.map((p) => String(p._id)));

  const cheapTier = pool
    .filter((p) => !chosenIds.has(String(p._id)) && p.basePrice <= 5000000)
    .sort(() => Math.random() - 0.5);
  const uncapped = cheapTier.slice(0, uncappedCount);
  uncapped.forEach((p) => chosenIds.add(String(p._id)));

  const remainder = pool.filter((p) => !chosenIds.has(String(p._id))).sort(() => Math.random() - 0.5);
  const mid = remainder.slice(0, midCount);

  return [...marquee, ...uncapped, ...mid];
};

// POST /api/auctions/start  { season, era }
const startAuction = async (req, res) => {
  try {
    const season = req.body.season || '2026';
    const era = req.body.era || 'current';

    const existing = await Auction.findOne({ season, status: { $in: ['scheduled', 'in_progress'] } });
    if (existing) {
      const populated = await existing.populate(LOT_POPULATE);
      return res.json({ message: 'An auction is already running for this season', auction: summarize(populated) });
    }

    const eraFilter = era === 'mixed' ? { $in: ['current', 'legend'] } : era;
    const fullPool = await Player.find({ auctionStatus: 'pending', era: eraFilter });

    if (fullPool.length === 0) {
      return res.status(400).json({ message: 'No unsigned players available to auction right now.' });
    }

    const hadMegaBefore = era === 'current' ? await Auction.exists({ name: 'Mega Auction' }) : true;
    const isMega = era === 'current' && !hadMegaBefore;
    const auctionName = era === 'legend' ? 'Legends Auction' : era === 'mixed' ? 'Mixed-Era Auction' : isMega ? 'Mega Auction' : `Mini Auction (${season})`;

    const cap = isMega ? MEGA_AUCTION_LOT_CAP : MINI_AUCTION_LOT_CAP;
    const curated = curatePool(fullPool, cap);

    // Shuffle for unpredictable lot order, then lead with a couple of marquee names for drama.
    const shuffled = [...curated];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    shuffled.sort((a, b) => (b.overallRating >= 88 ? 1 : 0) - (a.overallRating >= 88 ? 1 : 0));

    const allTeams = await Team.find({ isActive: true });
    let participatingTeams = allTeams;

    if (!isMega && era === 'current') {
      // Mini auctions are a top-up for franchises that already exist with a squad.
      // Brand-new (empty-squad) franchises wait for the next Mega Auction to join properly.
      const squadCounts = await Player.aggregate([
        { $match: { 'currentRecord.currentFranchise': { $ne: null } } },
        { $group: { _id: '$currentRecord.currentFranchise', count: { $sum: 1 } } },
      ]);
      const nonEmptyIds = new Set(squadCounts.filter((s) => s.count > 0).map((s) => String(s._id)));
      participatingTeams = allTeams.filter((t) => nonEmptyIds.has(String(t._id)));
    }

    const lots = shuffled.map((player, index) => ({
      player: player._id,
      basePrice: player.basePrice,
      currentPrice: player.basePrice,
      bidHistory: [],
      leadingTeam: null,
      status: 'upcoming',
      order: index,
    }));
    lots[0].status = 'live';

    await Player.updateMany({ _id: { $in: shuffled.map((p) => p._id) } }, { $set: { auctionStatus: 'in_auction' } });

    const auction = await Auction.create({
      season,
      name: auctionName,
      status: 'in_progress',
      participatingTeams: participatingTeams.map((t) => t._id),
      lots,
      currentLotIndex: 0,
    });

    const populated = await auction.populate(LOT_POPULATE);
    return res.status(201).json({
      message: `${auctionName} started with ${shuffled.length} lot(s)${
        fullPool.length > shuffled.length ? ` (${fullPool.length - shuffled.length} more players are waiting for a future auction)` : ''
      }`,
      auction: summarize(populated),
      poolInfo: { totalEligible: fullPool.length, includedInThisAuction: shuffled.length },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// POST /api/auctions/:id/bid
const placeBid = async (req, res) => {
  try {
    const teamId = requireManagedTeam(req, res);
    if (!teamId) return;

    const auction = await Auction.findById(req.params.id);
    if (!auction || auction.status !== 'in_progress') {
      return res.status(400).json({ message: 'This auction is not currently in progress' });
    }

    const lot = auction.lots[auction.currentLotIndex];
    if (!lot || !['upcoming', 'live'].includes(lot.status)) {
      return res.status(400).json({ message: 'There is no live lot to bid on right now' });
    }
    if (!auction.participatingTeams.some((id) => String(id) === String(teamId))) {
      return res.status(400).json({
        message: 'Your franchise is not part of this auction (brand-new franchises join at the next Mega Auction).',
      });
    }
    if (String(lot.leadingTeam) === String(teamId)) {
      return res.status(400).json({ message: 'Your franchise is already the highest bidder on this lot' });
    }

    const player = await Player.findById(lot.player);
    const team = await Team.findById(teamId);

    const nextPrice = lot.bidHistory.length === 0 ? lot.basePrice : lot.currentPrice + getBidIncrement(lot.currentPrice);

    const eligibility = await validateBidEligibility(team, player, nextPrice, auction);
    if (!eligibility.ok) {
      return res.status(400).json({ message: eligibility.reason });
    }

    lot.currentPrice = nextPrice;
    lot.leadingTeam = team._id;
    lot.status = 'live';
    lot.bidHistory.push({ team: team._id, amount: nextPrice, isAutoBid: false });

    // Let exactly one AI rival respond, so the human manager can react to each round.
    const counter = await pickAiCounter(auction, lot, player, team._id);
    if (counter) {
      lot.currentPrice = counter.nextPrice;
      lot.leadingTeam = counter.team._id;
      lot.bidHistory.push({ team: counter.team._id, amount: counter.nextPrice, isAutoBid: true });
    }

    await auction.save();
    const populated = await Auction.findById(auction._id).populate(LOT_POPULATE);
    return res.json({ auction: summarize(populated), aiCountered: Boolean(counter) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// POST /api/auctions/:id/pass - human manager steps back; AI teams fight it out and the lot is finalized
const passBid = async (req, res) => {
  try {
    const teamId = requireManagedTeam(req, res);
    if (!teamId) return;

    const auction = await Auction.findById(req.params.id);
    if (!auction || auction.status !== 'in_progress') {
      return res.status(400).json({ message: 'This auction is not currently in progress' });
    }
    const lot = auction.lots[auction.currentLotIndex];
    if (!lot || !['upcoming', 'live'].includes(lot.status)) {
      return res.status(400).json({ message: 'There is no live lot to pass on right now' });
    }

    const player = await Player.findById(lot.player);
    await runAiBiddingWar(auction, lot, player, teamId);
    await finalizeLot(auction, lot, auction.season);
    await auction.save();

    const populated = await Auction.findById(auction._id).populate(LOT_POPULATE);
    return res.json({ auction: summarize(populated) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// POST /api/auctions/:id/resolve - seal the deal when the human manager is leading and nobody else is countering
const resolveLot = async (req, res) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction || auction.status !== 'in_progress') {
      return res.status(400).json({ message: 'This auction is not currently in progress' });
    }
    const lot = auction.lots[auction.currentLotIndex];
    if (!lot || !['upcoming', 'live'].includes(lot.status)) {
      return res.status(400).json({ message: 'This lot has already been resolved' });
    }

    await finalizeLot(auction, lot, auction.season);
    await auction.save();

    const populated = await Auction.findById(auction._id).populate(LOT_POPULATE);
    return res.json({ auction: summarize(populated) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// POST /api/auctions/:id/next - advance to the next lot (or complete the auction)
const nextLot = async (req, res) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) return res.status(404).json({ message: 'Auction not found' });

    const currentLot = auction.lots[auction.currentLotIndex];
    if (currentLot && !['sold', 'unsold'].includes(currentLot.status)) {
      return res.status(400).json({ message: 'Resolve the current lot before moving on' });
    }

    if (auction.currentLotIndex + 1 >= auction.lots.length) {
      auction.status = 'completed';
      await auction.save();
      const populatedFinal = await Auction.findById(auction._id).populate(LOT_POPULATE);
      return res.json({ message: 'Auction completed - every lot has been resolved', auction: summarize(populatedFinal) });
    }

    auction.currentLotIndex += 1;
    auction.lots[auction.currentLotIndex].status = 'live';
    await auction.save();

    const populated = await Auction.findById(auction._id).populate(LOT_POPULATE);
    return res.json({ auction: summarize(populated) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

module.exports = { getCurrentAuction, startAuction, placeBid, passBid, resolveLot, nextLot };
