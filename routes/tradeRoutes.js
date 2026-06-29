const express = require('express');
const { proposeTrade, getTrades, acceptTrade, rejectTrade, cancelTrade } = require('../controllers/tradeController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/', protect, getTrades);
router.post('/', protect, proposeTrade);
router.patch('/:id/accept', protect, acceptTrade);
router.patch('/:id/reject', protect, rejectTrade);
router.patch('/:id/cancel', protect, cancelTrade);

module.exports = router;
