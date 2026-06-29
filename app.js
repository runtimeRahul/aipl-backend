// app.js — pure Express app, no listen() call.
// Imported by server.js (local dev) and api/index.js (Vercel serverless).
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const apiRouter = require('./routes/index');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',');
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));

// Only log in dev — too noisy / slow in serverless
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

app.use('/api', apiRouter);

app.get('/', (req, res) => {
  res.json({ message: 'AI Premier League API is running', docs: '/api/health' });
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
