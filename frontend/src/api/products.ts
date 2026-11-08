// ============================================================
// FILE: frontend/src/api/products.ts
// PURPOSE: Browser functions for the public catalogue.
// ============================================================

import { readJsonResponse } from "./http";
import type { CatalogResponse, Product, ProductDetail } from "../types/product";

export async function getProducts(
  filters: { department?: string; search?: string; limit?: number },
  signal?: AbortSignal,
): Promise<Product[]> {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 24) });
  if (filters.department) query.set("department", filters.department);
  if (filters.search) query.set("search", filters.search);

  const response = await fetch(`/api/products?${query}`, { signal });
  const result = await readJsonResponse<CatalogResponse>(response, "Unable to load the collection.");
  if (!Array.isArray(result.data)) {
    throw new Error("Invalid product data received");
  }
  return result.data;
}

// Throws ApiError with status 404 when the product doesn't exist.
export async function getProduct(slug: string, signal?: AbortSignal): Promise<ProductDetail> {
  const response = await fetch(`/api/products/${encodeURIComponent(slug)}`, { signal });
  const payload = await readJsonResponse<unknown>(response, "Unable to load this product.");

  // Accept either { data: product } or a direct object.
  const item: unknown =
    typeof payload === "object" && payload !== null && "data" in payload ? payload.data : payload;

  // Check essential fields before the page uses them.
  if (
    typeof item !== "object" ||
    item === null ||
    !("name" in item) ||
    typeof item.name !== "string" ||
    !("slug" in item) ||
    typeof item.slug !== "string" ||
    !("variants" in item) ||
    !Array.isArray(item.variants)
  ) {
    throw new Error("Invalid product details received");
  }

  return item as ProductDetail;
}
