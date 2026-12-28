/**
 * Expense wire shapes. `amount` is a decimal string — see
 * `inventory-response.dto.ts`.
 */

export interface ExpenseCategoryResponse {
  id: string;
  /** Display name in the request's language. */
  name: string;
  /** Base value for editing independently of the current language. */
  nameEn: string;
  /** Arabic name translation, for editing. */
  nameAr: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** How many expenses are filed under this category. */
  expenseCount: number;
}

export interface ExpenseResponse {
  id: string;
  expenseCategory: { id: string; name: string } | null;
  amount: string;
  /** Display description in the request's language. */
  description: string;
  /** Unlocalized values for the editor. */
  descriptionEn: string;
  descriptionAr: string | null;
  expenseDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseCategoryBreakdown {
  categoryId: string;
  categoryName: string;
  total: string;
  count: number;
}
