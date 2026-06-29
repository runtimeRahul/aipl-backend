const express = require('express');
const { getStadiums } = require('../controllers/stadiumController');

const router = express.Router();

router.get('/', getStadiums);

module.exports = router;
