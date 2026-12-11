const Product = require('./product.model');
const { asyncHandler } = require('../../utils/errors');

const PREFERRED_ORDER = ['iPhone', 'MacBook', 'AirPods'];

const listProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({}).lean();

  products.sort((a, b) => {
    const idxA = PREFERRED_ORDER.indexOf(a.name);
    const idxB = PREFERRED_ORDER.indexOf(b.name);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  res.status(200).json({ products });
});

module.exports = { listProducts };
