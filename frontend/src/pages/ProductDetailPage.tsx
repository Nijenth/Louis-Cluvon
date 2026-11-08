// ============================================================
// FILE: frontend/src/pages/ProductDetailPage.tsx
//
// PURPOSE:
// Load one product from Express and let the customer select
// an actual PostgreSQL product variant.
// ============================================================

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import NotFoundPage from "./NotFoundPage";
import "./ProductDetailPage.css";
import ProductGallery, { type ProductImage, } from "../components/ProductGallery";
import { useCart } from "../cart/CartContext";
import { usePageTitle } from "../utils/usePageTitle";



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
type ProductOptionValue = {
  code: string;
  label: string;
  hex: string | null;
};

// SECTION 2: One option group.
// Example: COLOUR with Ivory, Noir, Dusk Rose, Tabac.
type ProductOptionGroup = {
  code: string;
  label: string;
  values: ProductOptionValue[];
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
  const { slug } = useParams<{ slug: string }>();

  // Shared shopping bag counter.
  const { refreshCart } = useCart();


  // Store product information fetched from Express.
  const [product, setProduct] = useState<ProductDetail | null>(null);
  usePageTitle(product?.name ?? "Product");

  // Store the selected variant's SKU.
  const [selectedSku, setSelectedSku] = useState<string | null>(null);

  // ==========================================================
  // SECTION: ADD TO BAG REQUEST STATE
  //
  // PURPOSE:
  // Track the API request and display feedback to the customer.
  // ==========================================================

  const [isAddingToBag, setIsAddingToBag] = useState(false);

  const [bagMessage, setBagMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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
  // SECTION: ADD SELECTED PRODUCT TO SHOPPING BAG
  //
  // PURPOSE:
  // Send the currently selected variant SKU to our Express API.
  //
  // The backend validates inventory and determines the price.
  // ==========================================================

  async function addSelectedVariantToBag() {
    // Prevent requests without a valid, purchasable selection.
    if (
      !selectedVariant ||
      isAddingToBag ||
      selectedVariant.availability === "SOLD_OUT"
    ) {
      return;
    }

    setIsAddingToBag(true);
    setBagMessage(null);

    try {
      // SECTION 1: SEND SELECTED SKU TO EXPRESS
      const response = await fetch("/api/cart/items", {
        method: "POST",

        // Send the guest cart cookie through our Vite /api proxy.
        credentials: "same-origin",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          sku: selectedVariant.sku,
          quantity: 1,
        }),
      });

      // SECTION 2: HANDLE BACKEND REJECTIONS
      if (!response.ok) {
        throw new Error(
          response.status === 409
            ? "This configuration has insufficient stock."
            : "Unable to add this product to your bag.",
        );
      }

      // ==========================================================
      // SECTION: SYNCHRONIZE SHOPPING BAG COUNTER
      //
      // The product was added successfully.
      // Refresh the shared header count from Express.
      // ==========================================================
      await refreshCart();

      // SECTION 3: DISPLAY SUCCESS
      setBagMessage({
        type: "success",
        text: "Added to your shopping bag.",
      });

    } catch (error) {
      setBagMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong.",
      });
    } finally {
      setIsAddingToBag(false);
    }
  }


  // ==========================================================
  // SECTION 9: RENDER THE PRODUCT PAGE
  // ==========================================================

  if (error === "Product not found") {
    return (
      <NotFoundPage
        title="Product Not Found"
        message="This piece isn't in the collection any more, or the link is mistyped."
      />
    );
  }

  return (
    <main className="catalog-preview">
      <Link to="/collections" className="lc-back-link">← Back to Collection</Link>

      {loading && <p>Loading product details...</p>}

      {error && <p role="alert">We couldn't load this product. Please try again.</p>}

      {!loading && !error && product && (
        <article className="lc-product-detail">
          {/* LEFT COLUMN: Product images from Express API */}
          <ProductGallery images={product.images} />

          {/* RIGHT COLUMN: Product information and variant options */}
          <div className="lc-product-info">
            {/* SECTION: PRODUCT PURCHASE HEADER
    Price and availability come from the currently selected
    database variant, so both update when options change. */}

            <h1>{product.name}</h1>

            {selectedVariant && (
              <div className="lc-product-purchase-header">
                <p className="lc-product-price">
                  {formatPrice(selectedVariant.price)}
                </p>

                <p className="lc-product-availability" aria-live="polite">
                  {selectedVariant.availability === "IN_STOCK"
                    ? "Available"
                    : selectedVariant.availability === "LOW_STOCK"
                      ? "Limited availability"
                      : "Sold out"}
                </p>
              </div>
            )}

            {/* ==========================================================
    SECTION: PRODUCT IMAGE REFERENCE NOTICE

    PURPOSE:
    Explain when the available technical drawing does not
    represent the customer's selected product size.

    The current Keystone Bag SVG depicts Medium (28 cm).
    ========================================================== */}

            {product.slug === "keystone-bag" &&
              selectedVariant?.options.SIZE === "S" && (
                <p className="lc-image-reference-note" role="note">
                  Image reference: The technical drawing shows Medium
                  (28 cm), not the selected Small size. Small-size
                  dimensions and imagery are not yet available.
                </p>
              )}

            <p>{product.description ?? "No description available."}</p>

            {/* Generate an option group for each backend option. */}
            {selectedVariant && optionKeys.map((key) => {
              // Find the option metadata returned by our backend.
              // Example: key "COLOUR" -> Colour group.
              const metadataGroup = product.options.find(
                (group) => group.code === key
              );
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
                  {/* Display the customer-facing group name from Express. */}
                  <legend>{metadataGroup?.label ?? key}</legend>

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
                      // Find the label and optional swatch colour for this value.
                      const optionMetadata = metadataGroup?.values.find(
                        (item) => item.code === value
                      );

                      return (
                        <button
                          key={value}
                          type="button"
                          className={`lc-variant-button ${key === "COLOUR" ? "lc-colour-option" : ""
                            }`}
                          aria-pressed={isSelected}
                          disabled={!isCompatible}
                          onClick={() => selectOption(key, value)}
                        >
                          {/* SECTION: VISUAL COLOUR INDICATOR
      Only colour options with a hex value get a swatch.
      Screen readers use the visible text label instead. */}
                          {key === "COLOUR" && optionMetadata?.hex && (
                            <span
                              className="lc-colour-dot"
                              style={{ backgroundColor: optionMetadata.hex }}
                              aria-hidden="true"
                            />
                          )}

                          {/* Customer-facing label supplied by Express. */}
                          <span>{optionMetadata?.label ?? value}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}

            {/* Price comes from the selected database variant. */}
            {/* ==========================================================
    SECTION: SELECTED VARIANT AND ADD TO BAG

    PURPOSE:
    Display the selected SKU, purchase button,
    and feedback from the Express cart API.
    ========================================================== */}

            {selectedVariant ? (
              <>
                {/* SECTION 1: PRODUCT REFERENCE */}
                <section className="lc-variant-summary">
                  <p>Ref. {selectedVariant.sku}</p>
                </section>

                {/* SECTION 2: ADD TO BAG BUTTON */}
                <button
                  type="button"
                  className="lc-add-to-bag"
                  onClick={() => void addSelectedVariantToBag()}
                  disabled={
                    isAddingToBag ||
                    selectedVariant.availability === "SOLD_OUT"
                  }
                >
                  {isAddingToBag
                    ? "Adding..."
                    : selectedVariant.availability === "SOLD_OUT"
                      ? "Sold Out"
                      : "Add to Bag"}
                </button>

                {/* ==========================================================
    SECTION: SHOPPING BAG NAVIGATION

    PURPOSE:
    Allow customers to open their saved shopping bag.
    React Router handles navigation without reloading the page.
    ========================================================== */}

                <Link
                  to="/bag"
                  className="lc-view-shopping-bag"
                >
                  View Shopping Bag →
                </Link>

                {/* SECTION 3: API RESPONSE FEEDBACK */}
                {bagMessage && (
                  <p
                    role={bagMessage.type === "error" ? "alert" : "status"}
                    className={`lc-bag-message lc-bag-message--${bagMessage.type}`}
                  >
                    {bagMessage.text}
                  </p>
                )}
              </>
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