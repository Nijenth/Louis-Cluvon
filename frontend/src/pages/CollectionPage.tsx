// ============================================================
// FILE: frontend/src/pages/CollectionPage.tsx
//
// PURPOSE:
// Fetch real products from Express and display our catalog.
// ============================================================

// SECTION 1: Imports.
import { useEffect, useState } from "react";
import { Link } from "react-router";

import ProductGrid from "../components/ProductGrid";

import type {
  Product,
  CatalogResponse,
} from "../types/product";

// SECTION 2: Collection page component.
export default function CollectionPage() {

  // Store products retrieved from the database.
  const [products, setProducts] = useState<Product[]>([]);

  // Track the API request.
  const [loading, setLoading] = useState(true);

  // Store any API error.
  const [error, setError] = useState<string | null>(null);

  // SECTION 3: Fetch products when the page loads.
  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      try {
        // Request products through the Vite proxy.
        const response = await fetch("/api/products", {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`API returned HTTP ${response.status}`);
        }

        // Convert JSON to our typed API response.
        const result =
          (await response.json()) as CatalogResponse;

        if (!Array.isArray(result.data)) {
          throw new Error("Invalid product data received");
        }

        // Update React state.
        setProducts(result.data);

      } catch (err) {
        if (controller.signal.aborted) return;

        setError(
          err instanceof Error ? err.message : "Unknown error"
        );

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProducts();

    return () => controller.abort();
  }, []);

  // SECTION 4: Display the shopping catalog.
  return (
    <main>
      <section className="catalog-preview">

        {/* Navigate back to the homepage. */}
        <Link to="/">← Louis Cluvon Home</Link>

        <h1>Our Collection</h1>

        {/* Loading state */}
        {loading && <p>Loading products...</p>}

        {/* Error state */}
        {error && <p role="alert">Error: {error}</p>}

        {/* Product catalog */}
        {!loading && !error && (
          <>
            {products.length === 0 && (
              <p>No products available.</p>
            )}

            <ProductGrid products={products} />
          </>
        )}

      </section>
    </main>
  );
}