import { Schema, model, Model } from 'mongoose';
import { IProductRaw } from '../types';

const ProductRawSchema = new Schema<IProductRaw>(
  {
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
    scraped_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    raw_data: {
      type: Schema.Types.Mixed,
      required: true,
    },
    parse_status: {
      type: String,
      required: true,
      enum: ['success', 'failed'],
      default: 'success',
    },
    parse_error: {
      type: String,
      default: null,
    },
    discovery_job_id: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: 'ScrapeJob',
    },
  },
  {
    timestamps: false,
  }
);

// Indexes
ProductRawSchema.index({ trend_id: 1, source_site: 1 });
ProductRawSchema.index({ discovery_job_id: 1 });

export const ProductRaw: Model<IProductRaw> = model<IProductRaw>('ProductRaw', ProductRawSchema);
