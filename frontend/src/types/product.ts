import type { ProductImage } from "../components/ProductGallery";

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

// ============================================================
// PRODUCT DETAIL (GET /api/products/:slug)
// ============================================================

// SECTION 2: Define one database product variant.
export type ProductVariant = {
  sku: string;

  // Products can have different option names.
  // Example: Bags have SIZE, COLOUR, FINISH.
  // Suits may only have SIZE and COLOUR.
  options: Record<string, string>;

  price: {
    amount: number;
    currency: string;
  };

  availability: string;

};

// SECTION 3: Define the complete product.
export type ProductDetail = {
  name: string;
  slug: string;
  description?: string | null;
  variants: ProductVariant[];
  // Express always returns an array of image records.
  // Products without images receive an empty array [].
  images: ProductImage[];
  options: ProductOptionGroup[];
};

// ==========================================================
// SECTION: PRODUCT OPTION API TYPES
//
// PURPOSE:
// Describe the option metadata received from Express.
// ==========================================================

// SECTION 1: One selectable value.
// Example: Ivory, code IVO, hex #F2EDE4.
export type ProductOptionValue = {
  code: string;
  label: string;
  hex: string | null;
};

// SECTION 2: One option group.
// Example: COLOUR with Ivory, Noir, Dusk Rose, Tabac.
export type ProductOptionGroup = {
  code: string;
  label: string;
  values: ProductOptionValue[];
};
