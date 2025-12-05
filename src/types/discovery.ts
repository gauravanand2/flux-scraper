import { Types } from 'mongoose';

/**
 * Result returned from product discovery operations
 */
export interface DiscoveryResult {
  discoveredCount: number;
  hasMore: boolean;
  nextCursor?: string | null;
}

/**
 * Raw product data structure from marketplace connectors
 */
export interface RawProductData {
  sourceUrl: string;
  rawData: Record<string, unknown>;
  asin?: string; // Amazon-specific
  itemId?: string; // Walmart-specific
}

/**
 * Interface for marketplace product discovery connectors
 */
export interface ProductDiscoveryConnector {
  discoverProducts(
    searchTerm: string,
    pageCursor?: string
  ): Promise<{
    products: RawProductData[];
    nextCursor?: string | null;
  }>;
}
