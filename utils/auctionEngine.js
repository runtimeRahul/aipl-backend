const Player = require('../models/Player');
const Team = require('../models/Team');
const { assignJerseyNumber } = require('./jersey');

/**
 * Real IPL-style tiered bid increments (Section 12 - Auction Flow).
 */
const getBidIncrement = (currentPrice) => {
  if (currentPrice < 100000000) return 5000000; // < 1 Cr -> +5 Lakh
  if (currentPrice < 200000000) return 10000000; // 1-2 Cr -> +10 Lakh
  if (currentPrice < 500000000) return 20000000; // 2-5 Cr -> +20 Lakh
  return 50000000; // 5 Cr+ -> +50 Lakh
};

const getSquadComposition = async (teamId) => {
  const squad = await Player.find({ 'currentRecord.currentFranchise': teamId }).select('isOverseas role');
  const roleCounts = { Batter: 0, Bowler: 0, 'All-Rounder': 0, 'Wicketkeeper-Batter': 0 };
  squad.forEach((p) => {
    if (roleCounts[p.role] !== undefined) roleCounts[p.role] += 1;
  });
  return {
    squadSize: squad.length,
    overseasCount: squad.filter((p) => p.isOverseas).length,
    roleCounts,
  };
};

/**
 * Section 13 - AI Team Management: AI teams must respect budgets, respect overseas
 * limits, and never become invalid. This guard is shared by AI bids AND the human
 * manager's own bids, so nobody can break the rules of the auction.
 */
const validateBidEligibility = async (team, player, price, auction) => {
  const comp = await getSquadComposition(team._id);
  const remainingBudget = team.budget - team.budgetSpent;

  if (remainingBudget < price) {
    return { ok: false, reason: 'Insufficient purse remaining for this bid' };
  }
  if (comp.squadSize >= (auction.squadSizeLimit || 25)) {
    return { ok: false, reason: 'Squad size limit reached' };
  }
  if (player.isOverseas && comp.overseasCount >= (auction.overseasLimitPerSquad || 8)) {
    return { ok: false, reason: 'Overseas player limit reached for this squad' };
  }
  return { ok: true, comp, remainingBudget };
};

/**
 * How much an AI franchise is willing to pay for this player, given its remaining
 * purse, how many more players it still needs to reach the minimum squad size, and
 * how badly it needs this player's role (Section 13 - "Maintain Squad Balance").
 */
const aiWillingness = (team, player, comp, auction) => {
  const remainingBudget = team.budget - team.budgetSpent;
  const slotsStillNeeded = Math.max(0, (auction.squadSizeMin || 18) - comp.squadSize - 1);
  const reserve = slotsStillNeeded * 20000000; // keep at least 2 Cr per future mandatory slot
  const spendableNow = Math.max(0, remainingBudget - reserve);

  const ratingFactor = Math.max(0.6, player.overallRating / 70);
  const roleCount = comp.roleCounts[player.role] || 0;
  const roleNeedFactor = roleCount < 2 ? 1.35 : roleCount < 4 ? 1.05 : 0.85;
  const variance = 0.85 + Math.random() * 0.5; // keeps every auction a little different

  const willingness = player.basePrice * ratingFactor * roleNeedFactor * variance;
  return Math.min(willingness, spendableNow);
};

/**
 * Picks (at most) one AI team to counter-bid on the current lot. Returning a single
 * counter mirrors the PRD's "Two Teams Compete" framing - one response at a time,
 * giving the human manager room to react before the next round.
 */
const pickAiCounter = async (auction, lot, player, excludeTeamId) => {
  const candidates = auction.participatingTeams.filter(
    (id) => String(id) !== String(excludeTeamId) && String(id) !== String(lot.leadingTeam)
  );
  // shuffle so the same franchise doesn't always get first dibs
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const nextPrice = lot.currentPrice + getBidIncrement(lot.currentPrice);

  for (const teamId of candidates) {
    const team = await Team.findById(teamId);
    if (!team) continue;
    const comp = await getSquadComposition(team._id);
    const eligibility = await validateBidEligibility(team, player, nextPrice, auction);
    if (!eligibility.ok) continue;

    const willingness = aiWillingness(team, player, comp, auction);
    if (nextPrice <= willingness) {
      return { team, nextPrice };
    }
  }
  return null;
};

/**
 * Runs AI-only bidding to completion for the current lot (used after the human
 * manager passes). Caps iterations defensively even though finite budgets already
 * guarantee termination.
 */
const runAiBiddingWar = async (auction, lot, player, excludeTeamId) => {
  let iterations = 0;
  while (iterations < 60) {
    iterations += 1;
    const counter = await pickAiCounter(auction, lot, player, excludeTeamId);
    if (!counter) break;
    lot.currentPrice = counter.nextPrice;
    lot.leadingTeam = counter.team._id;
    lot.bidHistory.push({ team: counter.team._id, amount: counter.nextPrice, isAutoBid: true });
  }
  return lot;
};

const finalizeLot = async (auction, lot, season) => {
  if (lot.leadingTeam) {
    const team = await Team.findById(lot.leadingTeam);
    const player = await Player.findById(lot.player);

    team.budgetSpent += lot.currentPrice;
    await team.save();

    player.currentRecord.currentFranchise = team._id;
    player.currentRecord.lastAuctionPrice = lot.currentPrice;
    player.currentRecord.currentContractValue = lot.currentPrice;
    player.currentRecord.seasonInfo = season;
    player.currentRecord.isUnsold = false;
    player.auctionStatus = 'sold';
    if (!player.originalRecord.originalFranchise) {
      player.originalRecord.originalFranchise = team.shortName;
    }
    if (player.jerseyNumber === null || player.jerseyNumber === undefined) {
      player.jerseyNumber = await assignJerseyNumber(team._id);
    }
    await player.save();

    lot.status = 'sold';
    lot.soldTo = team._id;
    lot.soldPrice = lot.currentPrice;
  } else {
    const player = await Player.findById(lot.player);
    player.auctionStatus = 'unsold';
    player.currentRecord.isUnsold = true;
    await player.save();
    lot.status = 'unsold';
  }
  return lot;
};

module.exports = {
  getBidIncrement,
  getSquadComposition,
  validateBidEligibility,
  aiWillingness,
  pickAiCounter,
  runAiBiddingWar,
  finalizeLot,
};
