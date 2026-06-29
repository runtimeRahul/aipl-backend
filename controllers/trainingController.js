const Player = require('../models/Player');
const Training = require('../models/Training');

const INTENSITY_GAIN = {
  light: { min: 1, max: 2, fatigue: 4, injuryChance: 0.01 },
  normal: { min: 2, max: 4, fatigue: 9, injuryChance: 0.04 },
  intense: { min: 3, max: 6, fatigue: 16, injuryChance: 0.1 },
};

const BATTING_ATTRS = ['technique', 'timing', 'power', 'footwork', 'spinAbility', 'paceAbility', 'finishing', 'pressureHandling'];
const BOWLING_ATTRS = ['accuracy', 'swing', 'seam', 'variations', 'yorker', 'bouncer', 'deathBowling'];
const FIELDING_ATTRS = ['catching', 'throwing', 'reflexes', 'athleticism'];
const MENTAL_ATTRS = ['leadership', 'consistency', 'aggression', 'temperament'];

const ATTR_MAP = {
  batting: BATTING_ATTRS,
  bowling: BOWLING_ATTRS,
  fielding: FIELDING_ATTRS,
  mental: MENTAL_ATTRS,
};

// POST /api/training
// body: { playerId, focusArea: batting|bowling|fielding|mental|fitness, specificAttribute, intensity }
const runTrainingSession = async (req, res) => {
  try {
    const { playerId, focusArea, specificAttribute, intensity = 'normal' } = req.body;

    if (!req.user.managedTeam) {
      return res.status(400).json({ message: 'You need to be managing a franchise to run training sessions' });
    }
    if (!playerId || !focusArea) {
      return res.status(400).json({ message: 'playerId and focusArea are required' });
    }

    const player = await Player.findById(playerId);
    if (!player) return res.status(404).json({ message: 'Player not found' });
    if (String(player.currentRecord.currentFranchise) !== String(req.user.managedTeam)) {
      return res.status(403).json({ message: 'This player is not part of your squad' });
    }

    const plan = INTENSITY_GAIN[intensity] || INTENSITY_GAIN.normal;
    const gain = Math.floor(Math.random() * (plan.max - plan.min + 1)) + plan.min;

    let attributeBefore;
    let attributeAfter;
    let targetLabel;

    if (focusArea === 'fitness') {
      attributeBefore = player.development.fitness;
      attributeAfter = Math.min(100, attributeBefore + gain);
      player.development.fitness = attributeAfter;
      targetLabel = 'fitness';
    } else {
      const validAttrs = ATTR_MAP[focusArea];
      if (!validAttrs) {
        return res.status(400).json({ message: 'focusArea must be one of batting, bowling, fielding, mental, fitness' });
      }
      const attr = specificAttribute && validAttrs.includes(specificAttribute) ? specificAttribute : validAttrs[0];
      attributeBefore = player.attributes[focusArea][attr];
      attributeAfter = Math.min(99, attributeBefore + gain);
      player.attributes[focusArea][attr] = attributeAfter;
      targetLabel = attr;
    }

    // Training raises fatigue and carries a small, intensity-scaled injury-risk flag
    // (Section 14 - Training System / Section 19 - Player Development).
    player.development.fatigue = Math.min(100, player.development.fatigue + plan.fatigue);
    const injuryRiskTriggered = Math.random() < plan.injuryChance;
    // A high-fatigue, high-intensity session also dents fitness slightly to keep load management meaningful.
    if (intensity === 'intense') {
      player.development.fitness = Math.max(0, player.development.fitness - 3);
    }

    await player.save();

    const training = await Training.create({
      player: player._id,
      team: req.user.managedTeam,
      season: req.user.currentSeason || '2026',
      focusArea,
      specificAttribute: targetLabel,
      intensity,
      attributeBefore,
      attributeAfter,
      fatigueImpact: plan.fatigue,
      injuryRiskTriggered,
      automationMode: 'manual',
    });

    return res.status(201).json({
      message: `${player.fullName} trained ${targetLabel} from ${attributeBefore} to ${attributeAfter}`,
      training,
      player,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// GET /api/training?team=<teamId>&player=<playerId>
const getTrainingHistory = async (req, res) => {
  const filter = {};
  if (req.query.team) filter.team = req.query.team;
  if (req.query.player) filter.player = req.query.player;

  const history = await Training.find(filter).sort({ createdAt: -1 }).limit(50).populate('player', 'fullName role');
  return res.json({ count: history.length, history });
};

module.exports = { runTrainingSession, getTrainingHistory, ATTR_MAP };
