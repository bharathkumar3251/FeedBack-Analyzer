const express = require('express');
const { login } = require('./auth.controller');
const { requireDatabase } = require('../../middleware/requireDatabase');

const router = express.Router();

router.post('/login', requireDatabase, login);

module.exports = router;
