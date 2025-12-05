import { Schema, model, Model } from 'mongoose';
import { ISupplierMapping } from '../types';

const SupplierProductMappingSchema = new Schema(
  {
    product_id: { type: String, required: true },
    variant_id: { type: String, required: true },
    last_price: { type: Number, required: true },
    currency: { type: String, required: true, default: 'USD' },
    in_stock: { type: Boolean, required: true },
    estimated_delivery_days: { type: Number, required: true },
    shipping_cost: { type: Number, required: true },
    last_checked_at: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const SupplierMappingSchema = new Schema<ISupplierMapping>(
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
    cj_mapping: {
      type: SupplierProductMappingSchema,
      default: null,
    },
    w2b_mapping: {
      type: SupplierProductMappingSchema,
      default: null,
    },
    preferred_supplier: {
      type: String,
      enum: ['cj', 'w2b', null],
      default: null,
    },
    mapping_status: {
      type: String,
      required: true,
      enum: ['mapped', 'unmapped', 'partial'],
      default: 'unmapped',
    },
    last_checked_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
  }
);

// Indexes
SupplierMappingSchema.index({ flux_sku: 1 }, { unique: true });
SupplierMappingSchema.index({ trend_id: 1 });

export const SupplierMapping: Model<ISupplierMapping> = model<ISupplierMapping>(
  'SupplierMapping',
  SupplierMappingSchema
);
