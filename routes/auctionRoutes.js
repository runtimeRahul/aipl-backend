const express = require('express');
const {
  getCurrentAuction,
  startAuction,
  placeBid,
  passBid,
  resolveLot,
  nextLot,
} = require('../controllers/auctionController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/current', getCurrentAuction);
router.post('/start', protect, startAuction);
router.post('/:id/bid', protect, placeBid);
router.post('/:id/pass', protect, passBid);
router.post('/:id/resolve', protect, resolveLot);
router.post('/:id/next', protect, nextLot);

module.exports = router;
