/**
 * FILE: src/inventory/lockOrder.ts
 * PURPOSE: One ordering for locking Inventory rows.
 *
 * Checkout, reservation release and payment confirmation can touch
 * the same Inventory rows at the same time. Each must lock them in
 * the same order (ascending variantId, by plain code-unit
 * comparison, independent of locale), or PostgreSQL can deadlock.
 *
 * Global lock order: User (checkout) → Order → Inventory (by variantId).
 */

export function compareVariantIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
