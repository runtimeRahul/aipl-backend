const express = require('express');
const seedIfEmpty = require('../seed/index');

const router = express.Router();

// POST /api/seed  — protected by SEED_SECRET env var
// Call this once after deploying to Vercel to populate the database.
// curl -X POST https://your-backend.vercel.app/api/seed \
//      -H "x-seed-secret: your_seed_secret"
router.post('/', async (req, res) => {
  const secret = process.env.SEED_SECRET;
  if (!secret || req.headers['x-seed-secret'] !== secret) {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  try {
    await seedIfEmpty();
    return res.json({ message: 'Seed completed successfully' });
  } catch (err) {
    return res.status(500).json({ message: 'Seed failed', error: err.message });
  }
});

module.exports = router;
