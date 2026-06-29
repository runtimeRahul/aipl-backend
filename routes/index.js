const express = require('express');
const authRoutes = require('./authRoutes');
const teamRoutes = require('./teamRoutes');
const playerRoutes = require('./playerRoutes');
const auctionRoutes = require('./auctionRoutes');
const trainingRoutes = require('./trainingRoutes');
const stadiumRoutes = require('./stadiumRoutes');
const tradeRoutes = require('./tradeRoutes');
const assistantRoutes = require('./assistantRoutes');
const seedRoutes = require('./seedRoutes');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok', service: 'AIPL backend' }));

router.use('/auth', authRoutes);
router.use('/teams', teamRoutes);
router.use('/players', playerRoutes);
router.use('/auctions', auctionRoutes);
router.use('/training', trainingRoutes);
router.use('/stadiums', stadiumRoutes);
router.use('/trades', tradeRoutes);
router.use('/assistant', assistantRoutes);
router.use('/seed', seedRoutes);

module.exports = router;
