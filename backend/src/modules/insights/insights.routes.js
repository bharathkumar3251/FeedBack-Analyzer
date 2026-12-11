const express = require('express');
const { summarizeInsights, askInsights } = require('./insights.controller');
const { requireDatabase } = require('../../middleware/requireDatabase');
const { requireAdmin } = require('../../middleware/authMiddleware');

const router = express.Router();

router.post('/summary', requireAdmin, requireDatabase, summarizeInsights);
router.post('/ask', requireAdmin, requireDatabase, askInsights);

module.exports = router;
