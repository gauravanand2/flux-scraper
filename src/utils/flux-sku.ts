import crypto from 'crypto';

/**
 * Generate a stable short hash from a string
 * Used for creating unique flux_sku identifiers
 */
export function shortHash(input: string): string {
  const hash = crypto.createHash('sha256').update(input).digest('hex');
  // Take first 10 characters for a reasonably short but unique identifier
  return hash.substring(0, 10).toUpperCase();
}

/**
 * Generate a flux_sku from product identifiers
 * Format: FLX-{10-char-hash}
 *
 * The key is constructed from:
 * - source_site (amazon/walmart)
 * - asin (Amazon) or itemId (Walmart) or sourceUrl (fallback)
 *
 * This ensures the same product from the same marketplace always gets
 * the same flux_sku, enabling idempotent updates.
 */
export function generateFluxSku(
  sourceSite: 'amazon' | 'walmart',
  identifiers: {
    asin?: string;
    walmartItemId?: string;
    sourceUrl: string;
  }
): string {
  // Build a stable key for hashing
  const key = `${sourceSite}:${identifiers.asin || identifiers.walmartItemId || identifiers.sourceUrl}`;

  return `FLX-${shortHash(key)}`;
}
