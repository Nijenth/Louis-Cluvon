// ============================================================
// FILE: frontend/src/components/ProductCard.tsx
//
// PURPOSE:
// Display one Louis Cluvon product using data received
// from its parent component.
//
// This component does NOT fetch data from the backend.
// It receives an existing product through props.
// ============================================================

// SECTION 1: IMPORT OUR SHARED PRODUCT TYPE
import type { Product } from "../types/product";

// Link between pages without a full browser reload.
import { Link } from "react-router";

// SECTION 2: DEFINE THE COMPONENT'S PROPS
// Props are information passed from a parent component.
type ProductCardProps = {
  product: Product;
};

// SECTION 3: FORMAT DATABASE PRICES
// PostgreSQL stores USD amounts in cents.
// Example: 410000 cents becomes $4,100.00.
function formatPrice(price: Product["priceFrom"]): string {
  // Handle products that have no starting price.
  if (!price) {
    return "Price unavailable";
  }

  // Convert the amount into its display currency.
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
  }).format(price.amount / 100);
}

// SECTION 4: CREATE THE REUSABLE PRODUCT COMPONENT
export default function ProductCard({
  product,
}: ProductCardProps) {
  return (
    <article className="product-card">
      {/* SECTION 4A: DISPLAY PRODUCT BADGES */}
      {product.isNew && <p>New Arrival</p>}

      {/* SECTION 4B: DISPLAY PRODUCT INFORMATION */}
      {/* Open the selected product's detail page. */}
      <h3>
        <Link to={`/products/${encodeURIComponent(product.slug)}`}>
          {product.name}
        </Link>
      </h3>

      <p>Category: {product.categoryName}</p>

      {/* SECTION 4C: DISPLAY STARTING PRICE */}
      <p>Price: {formatPrice(product.priceFrom)}</p>

      {/* SECTION 4D: DISPLAY STOCK AVAILABILITY */}
      <p>
        {product.isAvailable
          ? "Available"
          : "Out of stock"}
      </p>

      <hr />
    </article>
  );
}