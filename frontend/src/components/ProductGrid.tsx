// ============================================================
// FILE: frontend/src/components/ProductGrid.tsx
//
// PURPOSE:
// Receive a list of products and render a ProductCard
// component for each product.
//
// This component does not fetch data from the backend.
// ============================================================

// SECTION 1: IMPORT THE REUSABLE PRODUCT CARD
import ProductCard from "./ProductCard";

// SECTION 2: IMPORT OUR SHARED PRODUCT TYPE
import type { Product } from "../types/product";

// SECTION 3: DEFINE COMPONENT PROPS
// ProductGrid expects an array of Product objects.
type ProductGridProps = {
  products: Product[];
};

// SECTION 4: DEFINE THE PRODUCT GRID COMPONENT
export default function ProductGrid({
  products,
}: ProductGridProps) {
  return (
    <div className="product-grid">

      {/* SECTION 5: CREATE A CARD FOR EVERY PRODUCT */}
      {products.map((product) => (
        <ProductCard
          key={product.slug}
          product={product}
        />
      ))}

    </div>
  );
}