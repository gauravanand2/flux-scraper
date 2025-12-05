import { Schema, model, Model } from 'mongoose';
import { IScrapeJob } from '../types';

const ScrapeJobSchema = new Schema<IScrapeJob>(
  {
    type: {
      type: String,
      required: true,
      enum: [
        'refresh_trends',
        'discover_products_for_category',
        'clean_products_for_trend',
        'supplier_check_for_category',
        'recalculate_rankings_for_trend',
      ],
    },
    state: {
      type: String,
      required: true,
      enum: ['pending', 'running', 'completed', 'failed', 'paused', 'partial'],
      default: 'pending',
    },
    payload: {
      type: Schema.Types.Mixed,
      required: true,
      default: {},
    },
    progress: {
      type: Schema.Types.Mixed,
      required: true,
      default: {},
    },
    attempts: {
      type: Number,
      required: true,
      default: 0,
    },
    max_attempts: {
      type: Number,
      required: true,
      default: 5,
    },
    last_error: {
      type: String,
      default: null,
    },
    scheduled_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    started_at: {
      type: Date,
      default: null,
    },
    finished_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: false,
  }
);

// Indexes for job polling
ScrapeJobSchema.index({ state: 1, type: 1, scheduled_at: 1 });

export const ScrapeJob: Model<IScrapeJob> = model<IScrapeJob>('ScrapeJob', ScrapeJobSchema);
