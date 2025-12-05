import { Types } from 'mongoose';

// ==================== Trend Types ====================
export type TrendSource = 'tiktok_top_products';
export type TrendStatus = 'new' | 'approved' | 'ignored';

export interface TrendMetrics {
  views?: number;
  ads_count?: number;
  other?: Record<string, unknown>;
}

export interface ITrend {
  _id: Types.ObjectId;
  source: TrendSource;
  name: string;
  region: string;
  metrics?: TrendMetrics;
  raw_payload?: Record<string, unknown>;
  status: TrendStatus;
  first_seen_at: Date;
  last_seen_at: Date;
  created_at: Date;
  updated_at: Date;
}

// ==================== Scrape Job Types ====================
export type JobType =
  | 'refresh_trends'
  | 'discover_products_for_category'
  | 'clean_products_for_trend'
  | 'supplier_check_for_category'
  | 'recalculate_rankings_for_trend';

export type JobState = 'pending' | 'running' | 'completed' | 'failed' | 'paused' | 'partial';

export interface JobPayload {
  trend_id?: Types.ObjectId;
  source_site?: 'amazon' | 'walmart';
  page_cursor?: string;
  region?: string;
  [key: string]: unknown;
}

export interface JobProgress {
  last_page?: number;
  processed_count?: number;
  last_processed_flux_sku?: string;
  [key: string]: unknown;
}

export interface IScrapeJob {
  _id: Types.ObjectId;
  type: JobType;
  state: JobState;
  payload: JobPayload;
  progress: JobProgress;
  attempts: number;
  max_attempts: number;
  last_error?: string | null;
  scheduled_at: Date;
  started_at?: Date | null;
  finished_at?: Date | null;
}

// ==================== Product Types ====================
export type SourceSite = 'amazon' | 'walmart';
export type ParseStatus = 'success' | 'failed';

export interface IProductRaw {
  _id: Types.ObjectId;
  trend_id: Types.ObjectId;
  source_site: SourceSite;
  source_url: string;
  scraped_at: Date;
  raw_data: Record<string, unknown>;
  parse_status: ParseStatus;
  parse_error?: string | null;
  discovery_job_id: Types.ObjectId;
}

export interface IProductClean {
  _id: Types.ObjectId;
  flux_sku: string;
  trend_id: Types.ObjectId;
  source_site: SourceSite;
  source_url: string;
  asin?: string;
  walmart_item_id?: string;
  title: string;
  price: number;
  currency: string;
  image_urls: string[];
  stock_text?: string;
  in_stock: boolean;
  rating?: number;
  review_count?: number;
  seller_name?: string;
  categories: string[];
  created_at: Date;
  updated_at: Date;
  raw_product_id: Types.ObjectId;
}

// ==================== Supplier Types ====================
export type Supplier = 'cj' | 'w2b';
export type MappingStatus = 'mapped' | 'unmapped' | 'partial';

export interface SupplierProductMapping {
  product_id: string;
  variant_id: string;
  last_price: number;
  currency: string;
  in_stock: boolean;
  estimated_delivery_days: number;
  shipping_cost: number;
  last_checked_at: Date;
}

export interface ISupplierMapping {
  _id: Types.ObjectId;
  flux_sku: string;
  trend_id: Types.ObjectId;
  cj_mapping?: SupplierProductMapping | null;
  w2b_mapping?: SupplierProductMapping | null;
  preferred_supplier?: Supplier | null;
  mapping_status: MappingStatus;
  last_checked_at: Date;
}

// ==================== Listing Types ====================
export type AvailabilityStatus = 'in_stock' | 'oos' | 'temp_unavailable';

export interface RankingMeta {
  trend_fit_score: number;
  price_score: number;
  availability_score: number;
  shipping_score: number;
  final_score: number;
}

export interface IListing {
  _id: Types.ObjectId;
  trend_id: Types.ObjectId;
  flux_sku: string;
  rank: number;
  pinned: boolean;
  banned: boolean;
  default_supplier: Supplier;
  current_price: number;
  estimated_delivery_days: number;
  availability_status: AvailabilityStatus;
  ranking_meta: RankingMeta;
  created_at: Date;
  updated_at: Date;
}
