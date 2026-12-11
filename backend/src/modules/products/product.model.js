const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    models: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'products',
  }
);

const Product = mongoose.model('Product', productSchema);

module.exports = Product;
