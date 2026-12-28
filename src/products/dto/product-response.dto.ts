import { StockMovementType } from '@prisma/client';

import { StockStatusValue } from '../../common/utils/stock-status.util';

/** A product as it appears in an admin list or table. */
export interface ProductListItem {
  id: string;
  /** Display name in the request's language (English by default). */
  name: string;
  /** Arabic translation, when set — always present in admin responses for editing. */
  nameEn: string;
  nameAr: string | null;
  slug: string;
  sku: string | null;
  brand: string | null;
  /** Display unit in the request's language. */
  unit: string;
  /** Arabic unit translation, when set. */
  unitEn: string;
  unitAr: string | null;
  isActive: boolean;
  category: { id: string; name: string; nameAr: string | null } | null;
  /** Decimal strings — see the note in `inventory-response.dto.ts`. */
  costPrice: string;
  sellingPrice: string;
  stockQuantity: number;
  minimumStock: number;
  stockStatus: StockStatusValue;
  primaryImageUrl: string | null;
  /**
   * True when the product appears on a purchase, sale or return.
   *
   * Drives the UI's delete-vs-deactivate choice. Stock movements alone do not
   * count: a mistyped product that was only ever given opening stock has no
   * financial history worth preserving.
   */
  hasTransactions: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductImageItem {
  id: string;
  imageUrl: string;
  publicId: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductDetail extends ProductListItem {
  /** Display description in the request's language. */
  description: string | null;
  /** Arabic description translation, when set. */
  descriptionEn: string | null;
  descriptionAr: string | null;
  images: ProductImageItem[];
}

/**
 * Compact product shape for the sale and purchase line pickers.
 *
 * Deliberately includes `costPrice` and `stockQuantity` — this is an admin-only
 * endpoint, and the person entering a sale needs to see what is on the shelf.
 */
export interface ProductOption {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  costPrice: string;
  sellingPrice: string;
  stockQuantity: number;
  isActive: boolean;
}

export interface OpeningStockSummary {
  quantity: number;
  movementType: StockMovementType;
  quantityAfter: number;
}
