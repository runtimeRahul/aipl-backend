// server.js — local development entry point only.
// For Vercel deployment, api/index.js is used instead.
require('dotenv').config();
const mongoose = require('mongoose');

const app = require('./app');
const connectDB = require('./config/db');
const seedIfEmpty = require('./seed/index');

const PORT = process.env.PORT || 5000;

const start = async () => {
  await connectDB();

  if (mongoose.connection.readyState === 1) {
    try {
      await seedIfEmpty();
    } catch (err) {
      console.error('[SEED] Auto-seed skipped due to error:', err.message);
    }
  }

  app.listen(PORT, () => {
    console.log(`[SERVER] AIPL backend listening on http://localhost:${PORT}`);
  });
};

start();
