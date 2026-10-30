// ============================================================
// FILE: frontend/src/App.tsx
//
// PURPOSE:
// Fetch products from our Express API and display them in React.
// ============================================================

// SECTION 1: IMPORT REACT HOOKS
import { useEffect, useState } from "react";

// SECTION: IMPORT THE PRODUCT GRID
import ProductGrid from "./components/ProductGrid";

// SECTION: IMPORT SHARED TYPES
import type { Product, CatalogResponse } from "./types/product";



// SECTION 4: MAIN REACT COMPONENT
function App() {

  // Products retrieved from PostgreSQL through Express.
  const [products, setProducts] = useState<Product[]>([]);

  // True while the API request is running.
  const [loading, setLoading] = useState(true);

  // Stores an error message if the request fails.
  const [error, setError] = useState<string | null>(null);

  // SECTION 5: FETCH PRODUCTS WHEN THE COMPONENT LOADS
  useEffect(() => {

    // Abort pending requests if the component unmounts.
    const controller = new AbortController();

    async function loadProducts() {
      try {
        // Request data from our existing API.
        // Vite forwards /api requests to Express on port 3001.
        const response = await fetch("/api/products", {
          signal: controller.signal,
        });

        // Reject unsuccessful HTTP responses.
        if (!response.ok) {
          throw new Error(`API returned HTTP ${response.status}`);
        }

        // Convert the JSON response into a JavaScript object.
        const result = (await response.json()) as CatalogResponse;

        // Verify that the expected product array exists.
        if (!Array.isArray(result.data)) {
          throw new Error("Invalid product data received");
        }

        // Save the products in React state.
        // React automatically updates the screen.
        setProducts(result.data);

      } catch (err) {
        // Don't display an error for an intentionally aborted request.
        if (controller.signal.aborted) return;

        // Store a readable error message.
        setError(
          err instanceof Error ? err.message : "Unknown error"
        );

      } finally {
        // Stop showing the loading message.
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    // Execute our asynchronous function.
    void loadProducts();

    // Clean up when the component unmounts.
    return () => controller.abort();

  }, []);


  // SECTION 7: DISPLAY THE STOREFRONT
  return (
    <main>
      <header>
        <h1>LOUIS CLUVON</h1>
        <p>Luxury Fashion & Lifestyle</p>
      </header>

      <section>
        <h2>Our Collection</h2>

        {/* Display a loading message while fetching. */}
        {loading && <p>Loading products...</p>}

        {/* Display an error if the API request fails. */}
        {error && <p role="alert">Error: {error}</p>}

        {/* Display products once loading succeeds. */}
        {!loading && !error && (
          <div>
            {products.length === 0 && (
              <p>No products available.</p>
            )}

            {/* SECTION: RENDER REUSABLE PRODUCT CARDS */}
            {/* SECTION: Display products using our reusable grid. */}
          <ProductGrid products={products} />
          </div>
        )}
      </section>
    </main>
  );
}

// SECTION 8: EXPORT THE COMPONENT
export default App;