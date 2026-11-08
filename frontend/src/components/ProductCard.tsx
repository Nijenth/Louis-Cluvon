// ============================================================
// FILE: frontend/src/components/ProductCard.tsx
// PURPOSE: One product in the collection grid. The whole card
// is a single link to the product page.
// ============================================================

import { Link } from "react-router";

import type { Product } from "../types/product";

type ProductCardProps = {
  product: Product;
};

// Prices arrive in minor units (cents).
function formatPrice(price: NonNullable<Product["priceFrom"]>): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
  }).format(price.amount / 100);
}

export default function ProductCard({ product }: ProductCardProps) {
  return (
    <article className="lc-product-card">
      <Link className="lc-product-card__link" to={`/products/${encodeURIComponent(product.slug)}`}>
        <div className="lc-product-card__media">
          {product.image ? (
            <img src={product.image.src} alt="" loading="lazy" />
          ) : (
            <span className="lc-product-card__placeholder" aria-hidden="true">
              LC
            </span>
          )}
          {product.isNew && <span className="lc-product-card__badge">New</span>}
        </div>
        <h2 className="lc-product-card__name">{product.name}</h2>
      </Link>
      <p className="lc-product-card__category">{product.categoryName}</p>
      <p className="lc-product-card__price">
        {product.priceFrom ? `From ${formatPrice(product.priceFrom)}` : "Price on request"}
      </p>
      {!product.isAvailable && <p className="lc-product-card__stock">Out of stock</p>}
    </article>
  );
}
