import { Schema, model, Model } from 'mongoose';
import { IProductClean } from '../types';

const ProductCleanSchema = new Schema<IProductClean>(
  {
    flux_sku: {
      type: String,
      required: true,
      unique: true,
    },
    trend_id: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: 'Trend',
    },
    source_site: {
      type: String,
      required: true,
      enum: ['amazon', 'walmart'],
    },
    source_url: {
      type: String,
      required: true,
    },
    asin: {
      type: String,
    },
    walmart_item_id: {
      type: String,
    },
    title: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      required: true,
      default: 'USD',
    },
    image_urls: {
      type: [String],
      required: true,
      default: [],
    },
    stock_text: {
      type: String,
    },
    in_stock: {
      type: Boolean,
      required: true,
      default: true,
    },
    rating: {
      type: Number,
      min: 0,
      max: 5,
    },
    review_count: {
      type: Number,
    },
    seller_name: {
      type: String,
    },
    categories: {
      type: [String],
      required: true,
      default: [],
    },
    raw_product_id: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: 'ProductRaw',
    },
  },
  {
    timestamps: {
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  }
);

// Indexes
ProductCleanSchema.index({ trend_id: 1 });
ProductCleanSchema.index({ flux_sku: 1 }, { unique: true });
ProductCleanSchema.index({ source_site: 1, asin: 1 });

export const ProductClean: Model<IProductClean> = model<IProductClean>(
  'ProductClean',
  ProductCleanSchema
);
