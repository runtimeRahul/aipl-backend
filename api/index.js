// Vercel serverless entry point — wraps the Express app
require('dotenv').config();
const mongoose = require('mongoose');

let isConnected = false;

const ensureDB = async () => {
  if (isConnected && mongoose.connection.readyState === 1) return;
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI environment variable is not set in Vercel');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  isConnected = true;
};

// Import app after dotenv so env vars are available
const app = require('../app');

module.exports = async (req, res) => {
  try {
    await ensureDB();
  } catch (err) {
    console.error('[VERCEL] DB connect failed:', err.message);
    return res.status(503).json({ message: 'Database unavailable', error: err.message });
  }
  return app(req, res);
};
