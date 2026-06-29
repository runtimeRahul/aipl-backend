const express = require('express');
const {
  getPlayers,
  getPlayerById,
  createPlayer,
  updatePlayer,
  getTagVocabulary,
} = require('../controllers/playerController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/meta/tags', getTagVocabulary);
router.get('/', getPlayers);
router.get('/:id', getPlayerById);
router.post('/', protect, createPlayer);
router.patch('/:id', protect, updatePlayer);

module.exports = router;
