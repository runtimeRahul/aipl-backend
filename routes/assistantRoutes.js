const express = require('express');
const { getStatus, chat, recommend, discuss } = require('../controllers/assistantController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.get('/status', getStatus);
router.post('/chat', chat);
router.post('/recommend', protect, recommend);
router.post('/discuss', protect, discuss);

module.exports = router;
