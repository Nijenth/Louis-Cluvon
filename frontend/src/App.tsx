// ============================================================
// FILE: frontend/src/App.tsx
//
// PURPOSE:
// Render the Louis Cluvon homepage and retrieve real products
// from our Express API backed by PostgreSQL.
// ============================================================

// SECTION 1: IMPORT REACT HOOKS
import { useEffect, useState } from "react";

// Newsletter and footer from the original Figma homepage.
import HomeNewsletter from "./components/HomeNewsletter";
import HomeFooter from "./components/HomeFooter";

// SECTION 2: IMPORT HOMEPAGE COMPONENTS
import HomeHero from "./components/HomeHero";
import HomeCollections from "./components/HomeCollections";
import HomeServices from "./components/HomeServices";

// SECTION 3: IMPORT DATABASE PRODUCT COMPONENTS
import ProductGrid from "./components/ProductGrid";

// SECTION 4: IMPORT SHARED TYPES AND STYLES
import type { Product, CatalogResponse } from "./types/product";
import "./App.css";

// ============================================================
// SECTION 5: MAIN APPLICATION COMPONENT
// ============================================================

function App() {
  // Store the products returned by our Express backend.
  const [products, setProducts] = useState<Product[]>([]);

  // Track the loading state of our API request.
  const [loading, setLoading] = useState(true);

  // Store any API error message.
  const [error, setError] = useState<string | null>(null);

  // ==========================================================
  // SECTION 6: FETCH PRODUCTS FROM EXPRESS
  // ==========================================================

  useEffect(() => {
    // Abort the request if React unmounts this component.
    const controller = new AbortController();

    async function loadProducts() {
      try {
        // Vite forwards this request to Express on port 3001.
        const response = await fetch("/api/products", {
          signal: controller.signal,
        });

        // Catch unsuccessful HTTP responses.
        if (!response.ok) {
          throw new Error(`API returned HTTP ${response.status}`);
        }

        // Convert the JSON response into a typed object.
        const result = (await response.json()) as CatalogResponse;

        // Verify that the API returned a product array.
        if (!Array.isArray(result.data)) {
          throw new Error("Invalid product data received");
        }

        // Save the products and trigger a React update.
        setProducts(result.data);

      } catch (err) {
        // Ignore intentionally aborted requests.
        if (controller.signal.aborted) return;

        // Store a readable error message.
        setError(
          err instanceof Error ? err.message : "Unknown error"
        );

      } finally {
        // Finish loading unless the request was aborted.
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    // Start the API request.
    void loadProducts();

    // Cleanup when the component unmounts.
    return () => controller.abort();
  }, []);

  // ==========================================================
  // SECTION 7: RENDER THE LOUIS CLUVON STOREFRONT
  // ==========================================================

  return (
    <main>
      {/* PART 1: Your original campaign hero and navigation */}
      <HomeHero />

      {/* PART 2: Women's and Men's Fashion campaign */}
      <HomeCollections />

      {/* PART 3: Louis Cluvon Services */}
      <HomeServices />

      {/* PART 4: Temporary database-connected product catalog */}
      <section id="shop" className="catalog-preview">
        <h2>Our Collection</h2>

        {/* Show a loading message while fetching products. */}
        {loading && <p>Loading products...</p>}

        {/* Show an error if the API request fails. */}
        {error && <p role="alert">Error: {error}</p>}

        {/* Render the products after a successful request. */}
        {!loading && !error && (
          <div>
            {products.length === 0 && (
              <p>No products available.</p>
            )}

            <ProductGrid products={products} />
          </div>
        )}
      </section>

            {/* PART 5: Newsletter */}
            <HomeNewsletter />

{/* PART 6: Footer */}
<HomeFooter />
    </main>
  );
}

// SECTION 8: EXPORT OUR APPLICATION
export default App;