// ============================================================
// FILE: frontend/src/pages/ProductDetailPage.tsx
//
// PURPOSE:
// Fetch and display one product using its URL slug.
// ============================================================

// SECTION 1: Imports.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";

// SECTION 2: Define the product information we need initially.
// We'll expand this when implementing product variants and images.
type ProductDetail = {
  name: string;
  slug: string;
  description?: string | null;
  variants?: unknown[];
  images?: unknown[];
};

// SECTION 3: Main component.
export default function ProductDetailPage() {
  // Read the slug from the browser URL.
  // Example: /products/keystone-bag
  // slug = "keystone-bag"
  const { slug } = useParams<{ slug: string }>();

  // Store the product returned by Express.
  const [product, setProduct] = useState<ProductDetail | null>(null);

  // Track loading and error states.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // SECTION 4: Fetch the selected product.
  useEffect(() => {
    const controller = new AbortController();

    // Reset the page when the slug changes.
    setLoading(true);
    setError(null);
    setProduct(null);

    async function loadProduct() {
      try {
        if (!slug) {
          throw new Error("Product slug is missing");
        }

        // Request one product from our existing Express API.
        const response = await fetch(
          `/api/products/${encodeURIComponent(slug)}`,
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? "Product not found"
              : `API returned HTTP ${response.status}`
          );
        }

        // Read the JSON without assuming its exact structure.
        const payload: unknown = await response.json();

        // Support either a direct product object or { data: product }.
        const item: unknown =
          typeof payload === "object" &&
          payload !== null &&
          "data" in payload
            ? payload.data
            : payload;

        // Check the essential field before using the result.
        if (
          typeof item !== "object" ||
          item === null ||
          !("name" in item) ||
          typeof item.name !== "string"
        ) {
          throw new Error("Invalid product details received");
        }

        setProduct(item as ProductDetail);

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

    void loadProduct();

    return () => controller.abort();
  }, [slug]);

  // SECTION 5: Render the product page.
  return (
    <main className="catalog-preview">
      <Link to="/collections">← Back to Collection</Link>

      {loading && <p>Loading product details...</p>}

      {error && <p role="alert">{error}</p>}

      {!loading && !error && product && (
        <article>
          <h1>{product.name}</h1>

          <p>{product.description ?? "No description available."}</p>

          <p>
            Variants: {product.variants?.length ?? 0}
          </p>

          <p>
            Product images: {product.images?.length ?? 0}
          </p>
        </article>
      )}
    </main>
  );
}