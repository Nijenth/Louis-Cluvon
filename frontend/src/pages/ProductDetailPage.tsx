// ============================================================
// FILE: frontend/src/pages/ProductDetailPage.tsx
//
// PURPOSE:
// Load one product from Express and let the customer select
// an actual PostgreSQL product variant.
// ============================================================

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import "./ProductDetailPage.css";
import ProductGallery, { type ProductImage, } from "../components/ProductGallery";



// SECTION 2: Define one database product variant.
type ProductVariant = {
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
type ProductDetail = {
  name: string;
  slug: string;
  description?: string | null;
  variants: ProductVariant[];
  // Express always returns an array of image records.
  // Products without images receive an empty array [].
  images: ProductImage[];
};

// SECTION 4: Format price from currency minor units.
function formatPrice(price: ProductVariant["price"]): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
  }).format(price.amount / 100);
}

// ============================================================
// SECTION 5: PRODUCT DETAIL PAGE
// ============================================================

export default function ProductDetailPage() {
  // Read the selected product slug from the browser URL.
  const { slug } = useParams<{ slug: string }>();

  // Store product information fetched from Express.
  const [product, setProduct] = useState<ProductDetail | null>(null);

  // Store the selected variant's SKU.
  const [selectedSku, setSelectedSku] = useState<string | null>(null);

  // Track the request status.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ==========================================================
  // SECTION 6: LOAD PRODUCT DATA
  // ==========================================================

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError(null);
    setProduct(null);
    setSelectedSku(null);

    async function loadProduct() {
      try {
        if (!slug) {
          throw new Error("Product slug is missing");
        }

        // Fetch the selected product from Express.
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

        // Parse the API response.
        const payload: unknown = await response.json();

        // Accept either { data: product } or a direct object.
        const item: unknown =
          typeof payload === "object" &&
            payload !== null &&
            "data" in payload
            ? payload.data
            : payload;

        // Check essential fields before accessing them.
        if (
          typeof item !== "object" ||
          item === null ||
          !("name" in item) ||
          typeof item.name !== "string" ||
          !("slug" in item) ||
          typeof item.slug !== "string" ||
          !("variants" in item) ||
          !Array.isArray(item.variants)
        ) {
          throw new Error("Invalid product details received");
        }

        const details = item as ProductDetail;

        // Save the product.
        setProduct(details);

        // Initially select the first available variant record.
        setSelectedSku(details.variants[0]?.sku ?? null);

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

    // Cancel an obsolete request if the route changes.
    return () => controller.abort();
  }, [slug]);

  // ==========================================================
  // SECTION 7: IDENTIFY THE SELECTED VARIANT
  // ==========================================================

  const selectedVariant =
    product?.variants.find(
      (variant) => variant.sku === selectedSku
    ) ?? null;

  // ============================================================
  // SECTION: DISCOVER AVAILABLE PRODUCT OPTIONS
  //
  // PURPOSE:
  // Build a list of option names from actual database variants.
  //
  // Example:
  // Keystone Bag -> ["SIZE", "COLOUR", "FINISH"]
  // Meridian Suit -> ["SIZE", "COLOUR"]
  // ============================================================

  const optionKeys = product
    ? Array.from(
      new Set(
        product.variants.flatMap((variant) =>
          Object.keys(variant.options)
        )
      )
    )
    : [];

  // ==========================================================
  // SECTION 8: HANDLE OPTION SELECTIONS
  // ==========================================================

  // Option names are dynamically supplied by the API.
  function selectOption(key: string, value: string) {
    if (!product || !selectedVariant) return;

    // Find a real database variant matching the new option
    // while preserving the other selected options.
    const matchingVariant = product.variants.find((variant) =>
      variant.options[key] === value &&
      optionKeys.every(
        (otherKey) =>
          otherKey === key ||
          variant.options[otherKey] ===
          selectedVariant.options[otherKey]
      )
    );

    // Change selection only when the combination exists.
    if (matchingVariant) {
      setSelectedSku(matchingVariant.sku);
    }
  }

  // ==========================================================
  // SECTION 9: RENDER THE PRODUCT PAGE
  // ==========================================================

  return (
    <main className="catalog-preview">
      <Link to="/collections">← Back to Collection</Link>

      {loading && <p>Loading product details...</p>}

      {error && <p role="alert">{error}</p>}

      {!loading && !error && product && (
        <article className="lc-product-detail">
          {/* LEFT COLUMN: Product images from Express API */}
          <ProductGallery images={product.images} />

          {/* RIGHT COLUMN: Product information and variant options */}
          <div className="lc-product-info">
            <h1>{product.name}</h1>

            <p>{product.description ?? "No description available."}</p>

            <p>Total variants: {product.variants.length}</p>

            {/* Generate an option group for each backend option. */}
            {selectedVariant && optionKeys.map((key) => {
              // Find all distinct values for this option.
              const values = [
                ...new Set(
                  product.variants.map(
                    (variant) => variant.options[key]
                  )
                ),
              ];

              return (
                <fieldset className="lc-variant-group" key={key}>
                  <legend>{key}</legend>

                  <div className="lc-variant-options">
                    {values.map((value) => {
                      const isSelected =
                        selectedVariant.options[key] === value;

                      // Check whether this option is compatible
                      // with the other currently selected values.
                      const isCompatible = product.variants.some(
                        (variant) =>
                          variant.options[key] === value &&
                          optionKeys.every(
                            (otherKey) =>
                              otherKey === key ||
                              variant.options[otherKey] ===
                              selectedVariant.options[otherKey]
                          )
                      );

                      return (
                        <button
                          key={value}
                          type="button"
                          className="lc-variant-button"
                          aria-pressed={isSelected}
                          disabled={!isCompatible}
                          onClick={() => selectOption(key, value)}
                        >
                          {value}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}

            {/* Price comes from the selected database variant. */}
            {selectedVariant ? (
              <section className="lc-variant-summary">
                <h2>Selected Configuration</h2>

                <p>SKU: {selectedVariant.sku}</p>

                <p>
                  Price: {formatPrice(selectedVariant.price)}
                </p>

                <p>
                  Availability: {selectedVariant.availability}
                </p>
              </section>
            ) : (
              <p>No product variants available.</p>
            )}

            {/* End of product information column */}
          </div>
        </article>
      )}
    </main>
  );
}