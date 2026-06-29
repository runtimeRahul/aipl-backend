const express = require('express');
const { runTrainingSession, getTrainingHistory } = require('../controllers/trainingController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/', getTrainingHistory);
router.post('/', protect, runTrainingSession);

module.exports = router;
