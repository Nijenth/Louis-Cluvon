// ============================================================
// FILE: frontend/src/components/ProductGrid.tsx
// PURPOSE: Lay out a list of products as cards.
// ============================================================

import ProductCard from "./ProductCard";
import type { Product } from "../types/product";

type ProductGridProps = {
  products: Product[];
};

export default function ProductGrid({ products }: ProductGridProps) {
  return (
    <ul className="lc-product-grid" aria-label="Products">
      {products.map((product) => (
        <li key={product.slug}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}
