// ============================================================
// FILE: frontend/src/types/product.ts
//
// PURPOSE:
// Define the structure of product information returned by
// the Louis Cluvon Express API.
//
// These types can be reused by multiple React components.
// ============================================================

// SECTION 1: DEFINE A PRODUCT
export type Product = {
    // Basic product information.
    name: string;
    slug: string;
    department: string;
    categoryName: string;
  
    // Product badges and availability.
    isNew: boolean;
    isAvailable: boolean;

    // First gallery image, or null when the product has none yet.
    image: { src: string; altText: string } | null;
  
    // Starting price from our PostgreSQL product variants.
    // Null means no starting price is available.
    priceFrom: {
      amount: number;
      currency: string;
    } | null;
  };
  
  // SECTION 2: DEFINE THE CATALOG API RESPONSE
  // Express returns the products inside a "data" array.
  export type CatalogResponse = {
    data: Product[];
  };