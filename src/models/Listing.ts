import { Schema, model, Model } from 'mongoose';
import { IListing } from '../types';

const RankingMetaSchema = new Schema(
  {
    trend_fit_score: { type: Number, required: true },
    price_score: { type: Number, required: true },
    availability_score: { type: Number, required: true },
    shipping_score: { type: Number, required: true },
    final_score: { type: Number, required: true },
  },
  { _id: false }
);

const ListingSchema = new Schema<IListing>(
  {
    trend_id: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: 'Trend',
    },
    flux_sku: {
      type: String,
      required: true,
    },
    rank: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
    },
    pinned: {
      type: Boolean,
      required: true,
      default: false,
    },
    banned: {
      type: Boolean,
      required: true,
      default: false,
    },
    default_supplier: {
      type: String,
      required: true,
      enum: ['cj', 'w2b'],
    },
    current_price: {
      type: Number,
      required: true,
    },
    estimated_delivery_days: {
      type: Number,
      required: true,
    },
    availability_status: {
      type: String,
      required: true,
      enum: ['in_stock', 'oos', 'temp_unavailable'],
      default: 'in_stock',
    },
    ranking_meta: {
      type: RankingMetaSchema,
      required: true,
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
ListingSchema.index({ trend_id: 1, rank: 1 });
ListingSchema.index({ trend_id: 1, flux_sku: 1 });

export const Listing: Model<IListing> = model<IListing>('Listing', ListingSchema);
