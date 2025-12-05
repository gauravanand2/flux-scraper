import mongoose, { Schema, Document } from 'mongoose';

export interface ITrendingCategory extends Document {
  product_name: string;
  category_path?: string;
  popularity?: string;
  popularity_change?: string;
  ctr?: string;
  cvr?: string;
  cpa?: string;
  cost?: string;

  // Detail page data
  impressions?: string;
  ad_view_rate?: string;
  likes?: string;
  shares?: string;
  comments?: string;
  related_hashtags?: string[];

  // Standard fields
  country: string;
  date_filter: string;
  detail_url?: string;
  captured_at: Date;
  metadata?: {
    scrape_duration_ms?: number;
    scraper_version?: string;
    [key: string]: any;
  };
}

const TrendingCategorySchema = new Schema<ITrendingCategory>(
  {
    product_name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    category_path: {
      type: String,
      trim: true,
    },
    popularity: String,
    popularity_change: String,
    ctr: String,
    cvr: String,
    cpa: String,
    cost: String,

    // Detail page fields
    impressions: String,
    ad_view_rate: String,
    likes: String,
    shares: String,
    comments: String,
    related_hashtags: [String],

    country: {
      type: String,
      required: true,
      uppercase: true,
      default: 'US',
    },
    date_filter: {
      type: String,
      required: true,
      default: 'Yesterday',
    },
    detail_url: String,
    captured_at: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: 'trending_categories',
  }
);

// Compound index for efficient queries
TrendingCategorySchema.index({ country: 1, date_filter: 1, captured_at: -1 });
TrendingCategorySchema.index({ product_name: 1, captured_at: -1 });

export const TrendingCategory = mongoose.model<ITrendingCategory>(
  'TrendingCategory',
  TrendingCategorySchema
);
