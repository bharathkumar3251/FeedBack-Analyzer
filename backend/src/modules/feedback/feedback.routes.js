const express = require('express');
const {
  createFeedback,
  listFeedback,
  updateFeedback,
  deleteFeedback,
} = require('./feedback.controller');
const { requireDatabase } = require('../../middleware/requireDatabase');
const { requireAdmin } = require('../../middleware/authMiddleware');

const router = express.Router();

router.post('/', requireDatabase, createFeedback);
router.get('/', requireAdmin, requireDatabase, listFeedback);
router.patch('/:id', requireAdmin, requireDatabase, updateFeedback);
router.delete('/:id', requireAdmin, requireDatabase, deleteFeedback);

module.exports = router;
