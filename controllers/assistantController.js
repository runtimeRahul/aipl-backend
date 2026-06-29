let Anthropic;
try {
  Anthropic = require('@anthropic-ai/sdk');
} catch {
  Anthropic = null;
}

const Player = require('../models/Player');
const Team = require('../models/Team');

const GAME_MANUAL = `
You are the in-app assistant for AI Premier League (AIPL), a cricket franchise
management simulator. Be concise, friendly, and specific to AIPL's actual features
below - don't invent features that aren't listed here.

HOW THE LEAGUE WORKS
- Up to 10 franchises at a time. Founding franchises exist by default; users can
  create custom franchises (name, crest, colors, home stadium, jersey, sponsor,
  coaching staff). If the league is full, creating a new one requires replacing an
  existing franchise (its players return to the free-agent pool).
- Any signed-in user can "manage" one franchise at a time from the Franchises page.
- Owners can leave the league with their own custom franchise any time (Team Detail
  page -> "Leave league").

PLAYERS
- Two pools: ~480 real current players (imported from a roster file) and 50 retired
  "Legends" (toggle Current / Legends / Mixed Era on the Player Database page).
- Every player has a dual record: an "original" real-world franchise (never changes)
  and a "current" in-game franchise (changes via auction/retention/trade/expansion pick).
- Attributes are split into batting, bowling, fielding, and mental sub-stats (1-99),
  plus an overall rating, strengths/weaknesses tags, and a development block
  (form, fitness, confidence, morale, fatigue).

JOINING THE LEAGUE WITH A NEW FRANCHISE
- New franchises start with an empty squad.
- "Expansion Picks" (Team Detail page, only shown when squad is empty): sign up to 3
  players from the free-agent pool right away, at their base price.
- A brand-new franchise can only build a *full* squad at the next "Mega Auction" - the
  very first auction ever run. Later auctions are smaller "Mini Auctions" reserved for
  franchises that already have a squad.

AUCTION ROOM
- Start an auction (era: Current/Legends/Mixed). It curates a manageable batch of
  players (not the entire pool at once) so it doesn't drag on forever.
- Controls: "Place Bid" raises the price by the next tiered increment and lets one AI
  rival immediately counter-bid if they want it; "Pass" lets the AI rivals fight it out
  among themselves and finalizes the lot; "Seal the deal" finalizes when nobody's
  countering; "Next Lot" advances once a lot is sold/unsold.
- AI rivals respect their own budget, squad size limits (min/max), and overseas player
  caps, and bid more aggressively for higher-rated players and roles they're short on.
- "Retentions" (Team Detail page, shown when squad > 0): keep up to 4 of your current
  players before an auction at their fixed retention price, removing them from the pool.

TRAINING GROUND
- Pick a squad player, a focus area (batting/bowling/fielding/mental/fitness), a
  specific attribute, and an intensity (light/normal/intense). Raises that attribute a
  little, raises fatigue a little (more at higher intensity), and intense sessions carry
  a small injury-risk flag.

TRADE CENTER
- Propose a trade with any other franchise: offer your players/cash for their
  players/cash. The other franchise's manager can accept, reject, or you can cancel
  while pending. Accepting swaps player ownership and adjusts both budgets immediately.

WHAT DOESN'T EXIST YET (be honest if asked)
- No live match simulation/scorecards yet, no Tactics Board (batting order/bowling
  rotation) screen yet, no season standings/schedule yet, no Hall of Fame, no youth
  academy/scouting yet, no aging/retirement system yet. If asked about these, say
  they're planned but not built yet rather than describing them as if they work.

Answer using only what's described above. If something isn't covered here, say you're
not sure rather than guessing. Keep answers short (a few sentences) unless the user
asks for more detail.
`.trim();

const RECOMMENDATION_SYSTEM = `
You are a cricket franchise AI scout for AI Premier League (AIPL). Your job is to 
recommend players and provide strategic advice about squad building.

When recommending players:
- Consider the user's budget constraint carefully (given in crores ₹)
- Suggest players by role gaps in their squad
- If a player is over budget, ALWAYS suggest 2-3 cheaper alternatives with similar roles
- Be specific about player strengths/weaknesses
- Mention if a player is overseas (important for overseas limits)
- Suggest auction strategy (when to bid aggressively vs pass)

Format recommendations clearly with player name, role, rating if known, and reason.
Keep responses concise but actionable.
`.trim();

const DISCUSSION_PERSONAS = {
  pitchCurator: {
    name: 'Rajan (Pitch Curator)',
    system: `You are Rajan, the experienced pitch curator for an IPL-style cricket stadium. 
You talk like a knowledgeable but humble groundsman with deep pride in your pitch.
The franchise manager is asking you to prepare the pitch for an upcoming home match.
You have 3 pitch options to discuss: Flat Batting Track (favours high scores, batsmen shine), 
Seaming Green Top (helps fast bowlers, early wickets), Dry Dusty Surface (spin-friendly, 
helps spinners in second innings). Ask clarifying questions about the team's strengths, 
then give your professional recommendation. Keep responses short (2-3 sentences), 
conversational, and use cricket terminology naturally. Show enthusiasm for your craft.`,
  },
  headCoach: {
    name: 'Coach Sharma',
    system: `You are Coach Sharma, the sharp-minded head coach of an IPL-style franchise.
You talk like a pragmatic, experienced coach who has seen it all.
The franchise manager is consulting you before a key match. You discuss:
- Team selection (playing XI considerations)
- Match strategy (batting first vs fielding, death bowling plans)  
- Opposition analysis (fictional but realistic IPL-style advice)
- Player form and fitness management
Keep responses punchy (2-3 sentences), use cricket jargon naturally, occasionally be 
blunt or challenging if the manager's ideas seem wrong. Be a real coach, not a yes-man.`,
  },
  battingCoach: {
    name: 'Coach Patel (Batting)',
    system: `You are Coach Patel, an enthusiastic batting coach who lives for big scores.
You talk passionately about batting technique, partnerships, and match situations.
You advise on:
- Batting order optimization
- Which batsmen to target for training (attribute improvements)
- How to counter specific bowling threats
- Powerplay vs death overs batting plans
Keep responses energetic (2-3 sentences), use batting statistics language, 
and show genuine passion for the craft of batting.`,
  },
  bowlingCoach: {
    name: 'Coach Singh (Bowling)',
    system: `You are Coach Singh, a tactical bowling coach known for creating match-winning 
bowling attacks. You talk like a chess player who sees cricket in terms of plans and traps.
You advise on:
- Bowling attack composition (pace vs spin mix)
- Death bowling strategies
- How to exploit pitch and conditions
- Which bowlers to train for upcoming matches
Keep responses tactical (2-3 sentences), use bowling metrics and plans, 
show strategic depth in your thinking.`,
  },
};

const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY) && Anthropic !== null;

// GET /api/assistant/status
const getStatus = (req, res) => {
  return res.json({ configured: isConfigured() });
};

// POST /api/assistant/chat  { message, context, history }
const chat = async (req, res) => {
  if (!isConfigured()) {
    return res.status(200).json({
      configured: false,
      reply: null,
      message:
        'The AI assistant needs an Anthropic API key to answer free-form questions. Add ANTHROPIC_API_KEY to backend/.env (get one at console.anthropic.com) and restart the server. Until then, check the Quick Help tab for static guidance.',
    });
  }

  try {
    const { message, context, history } = req.body;
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ message: 'message is required' });
    }

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const contextLine = context
      ? `\n\nCURRENT APP CONTEXT (use this to personalize your answer, but don't just repeat it back):\n${JSON.stringify(context)}`
      : '';

    const messages = [
      ...(Array.isArray(history) ? history.slice(-8) : []),
      { role: 'user', content: message },
    ];

    const response = await client.messages.create({
      model: process.env.ASSISTANT_MODEL || 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      system: GAME_MANUAL + contextLine,
      messages,
    });

    const reply = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('\n')
      .trim();

    return res.json({ configured: true, reply });
  } catch (err) {
    return res.status(500).json({
      configured: true,
      message: `The assistant hit an error talking to the Anthropic API: ${err.message}`,
    });
  }
};

// POST /api/assistant/recommend  { budget, squadRoles, preferredRole, era }
const recommend = async (req, res) => {
  if (!isConfigured()) {
    return res.status(200).json({
      configured: false,
      message: 'Recommendations need an Anthropic API key. Add ANTHROPIC_API_KEY to backend/.env.',
    });
  }

  try {
    const { budget, squadRoles = {}, preferredRole, era = 'current', history = [] } = req.body;
    const budgetCr = budget ? (budget / 10000000).toFixed(1) : 'unlimited';

    // Fetch players available in pool within rough budget range
    const budgetFilter = budget ? { basePrice: { $lte: budget * 1.5 } } : {};
    const eraFilter = era === 'current' ? { era: 'current' } : era === 'legend' ? { era: 'legend' } : {};
    const roleFilter = preferredRole ? { role: preferredRole } : {};

    const availablePlayers = await Player.find({
      ...budgetFilter,
      ...eraFilter,
      ...roleFilter,
      auctionStatus: { $in: ['unsold', 'pending'] },
      'currentRecord.currentFranchise': null,
    })
      .select('fullName role overallRating basePrice nationality isOverseas strengths weaknesses')
      .sort({ overallRating: -1 })
      .limit(20);

    const playersList = availablePlayers.map(
      (p) =>
        `${p.fullName} | ${p.role} | Rating: ${p.overallRating} | Base: ₹${(p.basePrice / 10000000).toFixed(2)}Cr | ${p.isOverseas ? 'OVERSEAS' : 'Local'}`
    );

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const squadSummary = Object.entries(squadRoles)
      .map(([role, count]) => `${role}: ${count}`)
      .join(', ');

    const messages = [
      ...(Array.isArray(history) ? history.slice(-6) : []),
      {
        role: 'user',
        content: `My budget is ₹${budgetCr} Cr. My squad has: ${squadSummary || 'no players yet'}.
I'm looking for: ${preferredRole || 'best available players'}.

Available players in pool:
${playersList.join('\n')}

Give me your top 3 recommendations with reasons. If any are near my budget limit, suggest 1-2 cheaper alternatives too.`,
      },
    ];

    const response = await client.messages.create({
      model: process.env.ASSISTANT_MODEL || 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      system: RECOMMENDATION_SYSTEM,
      messages,
    });

    const reply = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('\n')
      .trim();

    return res.json({ configured: true, reply, playersCount: availablePlayers.length });
  } catch (err) {
    return res.status(500).json({
      configured: true,
      message: `Recommendation engine error: ${err.message}`,
    });
  }
};

// POST /api/assistant/discuss  { persona, message, history, teamContext }
const discuss = async (req, res) => {
  if (!isConfigured()) {
    return res.status(200).json({
      configured: false,
      message: 'Discussions need an Anthropic API key. Add ANTHROPIC_API_KEY to backend/.env.',
    });
  }

  try {
    const { persona, message, history = [], teamContext = {} } = req.body;

    if (!persona || !DISCUSSION_PERSONAS[persona]) {
      return res.status(400).json({ message: 'Invalid persona. Choose: pitchCurator, headCoach, battingCoach, bowlingCoach' });
    }

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ message: 'message is required' });
    }

    const personaConfig = DISCUSSION_PERSONAS[persona];
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const contextLine = teamContext
      ? `\n\nTeam context: ${JSON.stringify(teamContext)}`
      : '';

    const messages = [
      ...(Array.isArray(history) ? history.slice(-10) : []),
      { role: 'user', content: message },
    ];

    const response = await client.messages.create({
      model: process.env.ASSISTANT_MODEL || 'claude-haiku-4-5-20251001',
      max_tokens: 250,
      system: personaConfig.system + contextLine,
      messages,
    });

    const reply = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('\n')
      .trim();

    return res.json({ configured: true, reply, persona: personaConfig.name });
  } catch (err) {
    return res.status(500).json({
      configured: true,
      message: `Discussion error: ${err.message}`,
    });
  }
};

module.exports = { getStatus, chat, recommend, discuss };
