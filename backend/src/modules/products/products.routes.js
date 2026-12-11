const express = require('express');
const { listProducts } = require('./products.controller');
const { requireDatabase } = require('../../middleware/requireDatabase');

const router = express.Router();

router.get('/', requireDatabase, listProducts);

module.exports = router;
