const express = require('express');
const {
  getTeams,
  getTeamById,
  createTeam,
  updateTeam,
  deleteTeam,
  retainPlayers,
  expansionPick,
  getUnretainedPool,
} = require('../controllers/teamController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/unretained-pool', getUnretainedPool);
router.get('/', getTeams);
router.get('/:id', getTeamById);
router.post('/', protect, createTeam);
router.patch('/:id', protect, updateTeam);
router.delete('/:id', protect, deleteTeam);
router.post('/:id/retain', protect, retainPlayers);
router.post('/:id/expansion-pick', protect, expansionPick);

module.exports = router;
