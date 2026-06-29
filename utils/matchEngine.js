const Player = require('../models/Player');

/* ------------------------------------------------------------------ */
/* Tactics resolution (Section 15)                                     */
/* ------------------------------------------------------------------ */

const canBowl = (player) =>
  player.role === 'Bowler' || player.role === 'All-Rounder' || player.bowlingStyle !== 'N/A';

const isKeeper = (player) => player.role === 'Wicketkeeper-Batter';

/**
 * Returns the team's saved Playing XI / batting order / field strategy if valid,
 * otherwise auto-builds a sensible XI from the squad (best 11 by rating, topped
 * up with bowling options so the side can actually field a full attack).
 */
const getEffectiveTactics = (team, squad) => {
  const squadIds = new Set(squad.map((p) => String(p._id)));
  const savedXI = (team.tactics?.playingXI || []).filter((id) => squadIds.has(String(id)));

  let playingXI;
  if (savedXI.length === 11) {
    playingXI = savedXI.map((id) => squad.find((p) => String(p._id) === String(id)));
  } else {
    const byRating = [...squad].sort((a, b) => b.overallRating - a.overallRating);
    playingXI = byRating.slice(0, 11);

    const bowlingCount = playingXI.filter(canBowl).length;
    if (bowlingCount < 4) {
      const reserves = byRating.slice(11).filter(canBowl);
      let needed = 4 - bowlingCount;
      const nonBowlersInXI = [...playingXI].filter((p) => !canBowl(p)).sort((a, b) => a.overallRating - b.overallRating);

      for (const reserve of reserves) {
        if (needed <= 0) break;
        const swapOut = nonBowlersInXI.shift();
        if (!swapOut) break;
        const idx = playingXI.findIndex((p) => String(p._id) === String(swapOut._id));
        if (idx !== -1) {
          playingXI[idx] = reserve;
          needed -= 1;
        }
      }
    }
  }

  const savedOrder = (team.tactics?.battingOrder || []).filter((id) =>
    playingXI.some((p) => String(p._id) === String(id))
  );

  let battingOrder;
  if (savedOrder.length === playingXI.length) {
    battingOrder = savedOrder.map((id) => playingXI.find((p) => String(p._id) === String(id)));
  } else {
    const rolePriority = { 'Wicketkeeper-Batter': 0, Batter: 0, 'All-Rounder': 1, Bowler: 2 };
    battingOrder = [...playingXI].sort((a, b) => {
      const pa = rolePriority[a.role] ?? 1;
      const pb = rolePriority[b.role] ?? 1;
      if (pa !== pb) return pa - pb;
      return b.overallRating - a.overallRating;
    });
  }

  return {
    playingXI,
    battingOrder,
    fieldStrategy: team.tactics?.fieldStrategy || 'balanced',
  };
};

/* ------------------------------------------------------------------ */
/* Bowler rotation                                                      */
/* ------------------------------------------------------------------ */

const phaseOf = (overIndex) => (overIndex < 6 ? 'powerplay' : overIndex >= 16 ? 'death' : 'middle');

const suitabilityScore = (player, phase) => {
  const b = player.attributes?.bowling || {};
  if (phase === 'death') return (b.deathBowling || 0) * 1.4 + (b.yorker || 0) * 1.1 + (b.variations || 0);
  if (phase === 'powerplay') return (b.swing || 0) * 1.2 + (b.seam || 0) * 1.1 + (b.accuracy || 0);
  return (b.variations || 0) * 1.2 + (b.accuracy || 0) + (b.seam || 0) * 0.5;
};

const pickBowler = (bowlingXI, oversBowledMap, lastBowlerId, overIndex, capPerBowler = 4) => {
  const phase = phaseOf(overIndex);
  const specialists = bowlingXI.filter(canBowl);
  const pool = specialists.length > 0 ? specialists : bowlingXI;

  const rank = (candidates) =>
    [...candidates].sort((a, b) => suitabilityScore(b, phase) - suitabilityScore(a, phase));

  const underCapExcludingLast = rank(
    pool.filter((p) => (oversBowledMap[p._id] || 0) < capPerBowler && String(p._id) !== String(lastBowlerId))
  );
  if (underCapExcludingLast.length > 0) return underCapExcludingLast[0];

  const underCapAny = rank(pool.filter((p) => (oversBowledMap[p._id] || 0) < capPerBowler));
  if (underCapAny.length > 0) return underCapAny[0];

  const anyExcludingLast = rank(bowlingXI.filter((p) => String(p._id) !== String(lastBowlerId)));
  if (anyExcludingLast.length > 0) return anyExcludingLast[0];

  return rank(bowlingXI)[0];
};

/* ------------------------------------------------------------------ */
/* Ball-by-ball outcome model                                          */
/* ------------------------------------------------------------------ */

const BASE_WEIGHTS = {
  powerplay: { dot: 30, one: 32, two: 6, three: 1, four: 18, six: 6, wicket: 5, wide: 2 },
  middle: { dot: 38, one: 34, two: 6, three: 1, four: 10, six: 4, wicket: 5, wide: 2 },
  death: { dot: 22, one: 24, two: 5, three: 1, four: 20, six: 14, wicket: 11, wide: 3 },
};

const battingSkillFor = (batter, bowler, phase) => {
  const bat = batter.attributes?.batting || {};
  const isPaceBowler = (bowler.attributes?.bowling?.swing || 0) + (bowler.attributes?.bowling?.seam || 0) >
    (bowler.attributes?.bowling?.variations || 0);
  const vsTypeSkill = isPaceBowler ? bat.paceAbility || 50 : bat.spinAbility || 50;
  const pressureWeight = phase === 'death' ? 0.3 : 0.1;

  const formFactor = (batter.development?.form ?? 70) / 70;
  const fitnessFactor = (batter.development?.fitness ?? 90) / 90;

  const base =
    (bat.technique || 50) * 0.25 +
    (bat.timing || 50) * 0.25 +
    (bat.power || 50) * 0.2 +
    vsTypeSkill * 0.2 +
    (bat.pressureHandling || 50) * pressureWeight;

  return base * (0.75 + 0.25 * formFactor) * (0.85 + 0.15 * fitnessFactor);
};

const bowlingSkillFor = (bowler, phase) => {
  const b = bowler.attributes?.bowling || {};
  const fitnessFactor = (bowler.development?.fitness ?? 90) / 90;
  const fatigueFactor = 1 - (bowler.development?.fatigue ?? 0) / 250;

  let base;
  if (phase === 'death') {
    base = (b.deathBowling || 50) * 0.4 + (b.yorker || 50) * 0.25 + (b.variations || 50) * 0.2 + (b.accuracy || 50) * 0.15;
  } else if (phase === 'powerplay') {
    base = (b.swing || 50) * 0.35 + (b.seam || 50) * 0.3 + (b.accuracy || 50) * 0.35;
  } else {
    base = (b.variations || 50) * 0.4 + (b.accuracy || 50) * 0.35 + (b.seam || 50) * 0.25;
  }

  return base * (0.85 + 0.15 * fitnessFactor) * Math.max(0.7, fatigueFactor);
};

const FIELD_MODIFIERS = {
  aggressive: { wicket: 1.25, boundary: 1.15, dot: 0.95 },
  balanced: { wicket: 1, boundary: 1, dot: 1 },
  defensive: { wicket: 0.8, boundary: 0.85, dot: 1.1 },
};

const rollOutcome = (batter, bowler, overIndex, bowlingFieldStrategy) => {
  const phase = phaseOf(overIndex);
  const weights = { ...BASE_WEIGHTS[phase] };

  const batSkill = battingSkillFor(batter, bowler, phase);
  const bowlSkill = bowlingSkillFor(bowler, phase);
  const diff = batSkill - bowlSkill; // roughly -50..+50
  const shift = (diff / 100) * 18; // tuned scaling factor

  weights.dot = Math.max(2, weights.dot - shift * 0.7);
  weights.four = Math.max(0, weights.four + shift * 0.5);
  weights.six = Math.max(0, weights.six + shift * 0.3);
  weights.wicket = Math.max(0.5, weights.wicket - shift * 0.35);
  weights.one = Math.max(2, weights.one + shift * 0.1);

  const mod = FIELD_MODIFIERS[bowlingFieldStrategy] || FIELD_MODIFIERS.balanced;
  weights.wicket *= mod.wicket;
  weights.four *= mod.boundary;
  weights.six *= mod.boundary;
  weights.dot *= mod.dot;

  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (const [outcome, weight] of Object.entries(weights)) {
    if (roll < weight) return outcome;
    roll -= weight;
  }
  return 'dot';
};

const dismissalText = (type, bowlerName, fielderName, keeperName) => {
  switch (type) {
    case 'bowled':
      return `b. ${bowlerName}`;
    case 'lbw':
      return `lbw b. ${bowlerName}`;
    case 'stumped':
      return `st. ${keeperName} b. ${bowlerName}`;
    case 'run_out':
      return `run out (${fielderName})`;
    default:
      return `c. ${fielderName} b. ${bowlerName}`;
  }
};

/* ------------------------------------------------------------------ */
/* Innings simulation                                                   */
/* ------------------------------------------------------------------ */

const simulateInnings = ({ battingTeamId, bowlingTeamId, battingOrder, bowlingXI, bowlingFieldStrategy, oversLimit, target }) => {
  const battingCardMap = new Map(
    battingOrder.map((p, idx) => [
      String(p._id),
      { player: p._id, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissal: '', battingPosition: idx + 1 },
    ])
  );
  const bowlingCardMap = new Map();
  const oversBowledMap = {};
  const oversSummary = [];

  let totalRuns = 0;
  let totalWickets = 0;
  let extras = 0;
  let strikerIdx = 0;
  let nonStrikerIdx = 1;
  let lastBowlerId = null;
  let oversCompleted = 0;
  const maxWickets = battingOrder.length - 1;

  for (let over = 0; over < oversLimit; over += 1) {
    if (totalWickets >= maxWickets) break;
    if (target !== null && totalRuns >= target) break;

    const bowler = pickBowler(bowlingXI, oversBowledMap, lastBowlerId, over);
    lastBowlerId = bowler._id;
    oversBowledMap[bowler._id] = (oversBowledMap[bowler._id] || 0) + 1;
    if (!bowlingCardMap.has(String(bowler._id))) {
      bowlingCardMap.set(String(bowler._id), { player: bowler._id, overs: 0, runsConceded: 0, wickets: 0, economy: 0 });
    }
    const bowlerCard = bowlingCardMap.get(String(bowler._id));
    bowlerCard.overs += 1;

    let runsThisOver = 0;
    let legalBalls = 0;
    let wideSafety = 0;

    while (legalBalls < 6) {
      if (totalWickets >= maxWickets) break;
      if (target !== null && totalRuns >= target) break;

      const striker = battingOrder[strikerIdx];
      const strikerCard = battingCardMap.get(String(striker._id));
      const outcome = rollOutcome(striker, bowler, over, bowlingFieldStrategy);

      if (outcome === 'wide') {
        wideSafety += 1;
        totalRuns += 1;
        extras += 1;
        runsThisOver += 1;
        bowlerCard.runsConceded += 1;
        if (wideSafety > 8) legalBalls += 1; // safety valve, extremely rare
        continue;
      }

      legalBalls += 1;
      strikerCard.balls += 1;

      if (outcome === 'wicket') {
        const isRunOut = Math.random() < 0.15;
        totalWickets += 1;
        strikerCard.isOut = true;

        const fielderPool = bowlingXI.filter((p) => String(p._id) !== String(bowler._id));
        const fielder = fielderPool[Math.floor(Math.random() * fielderPool.length)] || bowler;
        const keeper = bowlingXI.find(isKeeper) || fielder;

        if (isRunOut) {
          strikerCard.dismissal = dismissalText('run_out', null, fielder.fullName, null);
        } else {
          const roll = Math.random();
          const type = roll < 0.45 ? 'bowled' : roll < 0.8 ? 'caught' : roll < 0.95 ? 'lbw' : 'stumped';
          if (type !== 'stumped') {
            strikerCard.dismissal = dismissalText(type, bowler.fullName, fielder.fullName, null);
          } else if (bowlingXI.some(isKeeper)) {
            strikerCard.dismissal = dismissalText('stumped', bowler.fullName, null, keeper.fullName);
          } else {
            strikerCard.dismissal = dismissalText('caught', bowler.fullName, fielder.fullName, null);
          }
          bowlerCard.wickets += 1;
        }

        strikerIdx = Math.max(strikerIdx, nonStrikerIdx) + 1;
        if (strikerIdx >= battingOrder.length) strikerIdx = nonStrikerIdx; // safety
        continue;
      }

      const runsMap = { dot: 0, one: 1, two: 2, three: 3, four: 4, six: 6 };
      const runs = runsMap[outcome] ?? 0;
      strikerCard.runs += runs;
      totalRuns += runs;
      runsThisOver += runs;
      bowlerCard.runsConceded += runs;
      if (runs === 4) strikerCard.fours += 1;
      if (runs === 6) strikerCard.sixes += 1;

      if (runs % 2 === 1) {
        [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      }
    }

    oversCompleted += 1;
    oversSummary.push(runsThisOver);
    bowlerCard.economy = bowlerCard.overs > 0 ? Number((bowlerCard.runsConceded / bowlerCard.overs).toFixed(2)) : 0;

    // swap strike at the end of the over
    [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
  }

  return {
    battingTeam: battingTeamId,
    bowlingTeam: bowlingTeamId,
    totalRuns,
    totalWickets,
    oversBowled: oversCompleted,
    extras,
    battingCard: Array.from(battingCardMap.values()),
    bowlingCard: Array.from(bowlingCardMap.values()),
    oversSummary,
  };
};

/* ------------------------------------------------------------------ */
/* Full match simulation                                               */
/* ------------------------------------------------------------------ */

const simulateMatch = async ({ homeTeam, awayTeam, homeSquad, awaySquad, oversLimit = 20 }) => {
  const homeTactics = getEffectiveTactics(homeTeam, homeSquad);
  const awayTactics = getEffectiveTactics(awayTeam, awaySquad);

  const tossWinnerIsHome = Math.random() < 0.5;
  const battingFirst = tossWinnerIsHome
    ? { team: homeTeam, tactics: homeTactics }
    : { team: awayTeam, tactics: awayTactics };
  const bowlingFirst = tossWinnerIsHome
    ? { team: awayTeam, tactics: awayTactics }
    : { team: homeTeam, tactics: homeTactics };

  const firstInnings = simulateInnings({
    battingTeamId: battingFirst.team._id,
    bowlingTeamId: bowlingFirst.team._id,
    battingOrder: battingFirst.tactics.battingOrder,
    bowlingXI: bowlingFirst.tactics.playingXI,
    bowlingFieldStrategy: bowlingFirst.tactics.fieldStrategy,
    oversLimit,
    target: null,
  });

  const secondInnings = simulateInnings({
    battingTeamId: bowlingFirst.team._id,
    bowlingTeamId: battingFirst.team._id,
    battingOrder: bowlingFirst.tactics.battingOrder,
    bowlingXI: battingFirst.tactics.playingXI,
    bowlingFieldStrategy: battingFirst.tactics.fieldStrategy,
    oversLimit,
    target: firstInnings.totalRuns + 1,
  });

  let winner = null;
  let resultSummary = '';
  if (secondInnings.totalRuns >= firstInnings.totalRuns + 1) {
    winner = bowlingFirst.team._id;
    const wicketsInHand = secondInnings.battingCard.length - 1 - secondInnings.totalWickets;
    resultSummary = `${bowlingFirst.team.name} won by ${Math.max(wicketsInHand, 1)} wicket${wicketsInHand === 1 ? '' : 's'}`;
  } else if (secondInnings.totalRuns === firstInnings.totalRuns) {
    resultSummary = 'Match tied';
  } else {
    winner = battingFirst.team._id;
    const margin = firstInnings.totalRuns - secondInnings.totalRuns;
    resultSummary = `${battingFirst.team.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
  }

  const scoreFor = (card) => card.runs * 1.2 + card.fours * 1 + card.sixes * 2;
  const wicketScoreFor = (card) => card.wickets * 22 - card.economy * 1.5;
  let bestScore = -Infinity;
  let manOfTheMatch = null;
  [...firstInnings.battingCard, ...secondInnings.battingCard].forEach((c) => {
    const s = scoreFor(c);
    if (s > bestScore) {
      bestScore = s;
      manOfTheMatch = c.player;
    }
  });
  [...firstInnings.bowlingCard, ...secondInnings.bowlingCard].forEach((c) => {
    const s = wicketScoreFor(c);
    if (s > bestScore) {
      bestScore = s;
      manOfTheMatch = c.player;
    }
  });

  return {
    innings: [firstInnings, secondInnings],
    winner,
    resultSummary,
    manOfTheMatch,
    tossWinnerIsHome,
  };
};

module.exports = {
  canBowl,
  isKeeper,
  getEffectiveTactics,
  simulateMatch,
};
