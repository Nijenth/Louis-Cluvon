import "./ProductGallery.css";

// SECTION 1: API IMAGE STRUCTURE
// These properties come from our Express product API.
export type ProductImage = {
  id: string;
  role: string;
  src: string;
  altText: string;
  position: number;
};

type ProductGalleryProps = {
  images: ProductImage[];
};

// SECTION 2: REUSABLE GALLERY COMPONENT
export default function ProductGallery({
  images,
}: ProductGalleryProps) {
  // Make a copy before sorting so we never mutate
  // the original product data received from React props.
  const sortedImages = [...images].sort(
    (a, b) => a.position - b.position
  );

  // Handle products without images gracefully.
  if (sortedImages.length === 0) {
    return (
      <section
        className="lc-product-gallery-empty"
        aria-label="Product images"
      >
        <p>Product imagery is not yet available.</p>
      </section>
    );
  }

  return (
    <section
      className="lc-product-gallery"
      aria-label="Product images"
    >
      {sortedImages.map((image, index) => (
        <figure
          className="lc-product-gallery-item"
          key={image.id}
        >
          {/* Display the product image using its database URL.
    The alt text provides an accessible description.
    We don't add a visible caption because the original
    technical drawings already contain their own labels. */}
          <img
            src={image.src}
            alt={image.altText}
            loading={index === 0 ? "eager" : "lazy"}
            decoding="async"
          />
        </figure>
      ))}
    </section>
  );
}