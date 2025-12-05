/**
 * Types for Supplier Integration Module
 *
 * Handles mapping cleaned products to supplier products
 * from CJ Dropshipping and Wholesale2B
 */

import { Types } from 'mongoose';

/**
 * Result returned by supplier check operations
 */
export interface SupplierCheckResult {
  processedCount: number;      // Total products checked
  mappedCount: number;          // Products successfully mapped
  unmappedCount: number;        // Products without supplier match
  hasMore: boolean;             // More products to process
  lastProcessedCleanId?: string | null;  // Cursor for next batch
}

/**
 * Options for supplier check operations
 */
export interface SupplierCheckOptions {
  batchSize?: number;           // Products per batch (default: 100)
  lastProcessedCleanId?: string | null;  // Resume from this ID
}

/**
 * Supplier product data from API
 */
export interface SupplierProduct {
  supplierId: string;           // Supplier's product ID
  supplierName: string;         // "cj_dropshipping" | "wholesale2b"
  productName: string;
  price: number;
  currency: string;
  imageUrls: string[];
  inStock: boolean;
  shippingTime?: string;        // e.g., "3-7 days"
  moq?: number;                 // Minimum order quantity
  metadata?: Record<string, any>;  // Additional supplier data
}

/**
 * Match result from supplier connector
 */
export interface SupplierMatch {
  product: SupplierProduct;
  matchScore: number;           // 0-1, how well it matches
  matchMethod: 'exact' | 'fuzzy' | 'manual';
}

/**
 * Supplier connector interface
 */
export interface SupplierConnector {
  /**
   * Search for products matching the query
   * @param query - Product name or keywords
   * @param options - Search options (filters, pagination, etc.)
   * @returns Array of supplier products
   */
  searchProducts(query: string, options?: any): Promise<SupplierProduct[]>;

  /**
   * Find best match for a cleaned product
   * @param productName - Product name from marketplace
   * @param price - Reference price
   * @returns Best matching supplier product or null
   */
  findBestMatch(productName: string, price: number): Promise<SupplierMatch | null>;
}

/**
 * Data to be stored in supplier_mappings collection
 */
export interface SupplierMappingData {
  trend_id: Types.ObjectId;
  flux_sku: string;             // From products_clean
  clean_product_id: Types.ObjectId;
  supplier_name: 'cj_dropshipping' | 'wholesale2b';
  supplier_product_id: string;
  supplier_product_name: string;
  supplier_price: number;
  supplier_currency: string;
  marketplace_price: number;    // From products_clean
  price_difference: number;     // marketplace_price - supplier_price
  margin_percentage: number;    // (price_difference / marketplace_price) * 100
  match_score: number;
  match_method: 'exact' | 'fuzzy' | 'manual';
  in_stock: boolean;
  shipping_time?: string;
  moq?: number;
  supplier_metadata?: Record<string, any>;
}
