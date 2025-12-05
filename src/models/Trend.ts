import { Schema, model, Model } from 'mongoose';
import { ITrend } from '../types';

const TrendSchema = new Schema<ITrend>(
  {
    source: {
      type: String,
      required: true,
      enum: ['tiktok_top_products'],
      default: 'tiktok_top_products',
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    region: {
      type: String,
      required: true,
      default: 'US',
    },
    metrics: {
      views: { type: Number },
      ads_count: { type: Number },
      other: { type: Schema.Types.Mixed },
    },
    raw_payload: {
      type: Schema.Types.Mixed,
    },
    status: {
      type: String,
      required: true,
      enum: ['new', 'approved', 'ignored'],
      default: 'new',
    },
    first_seen_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    last_seen_at: {
      type: Date,
      required: true,
      default: Date.now,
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
TrendSchema.index({ status: 1, region: 1 });
TrendSchema.index({ name: 1, region: 1 });

export const Trend: Model<ITrend> = model<ITrend>('Trend', TrendSchema);
