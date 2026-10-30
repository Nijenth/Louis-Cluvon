// ============================================================
// FILE: frontend/src/components/HomeNewsletter.tsx
//
// PURPOSE:
// Display the newsletter section from the original
// Louis Cluvon homepage design.
//
// NOTE:
// Email subscriptions are not connected to the backend yet.
// ============================================================

import "./HomeNewsletter.css";

// SECTION 1: Newsletter component.
export default function HomeNewsletter() {
  return (
    <section
      className="lc-newsletter"
      aria-labelledby="lc-newsletter-heading"
    >
      {/* SECTION 2: Newsletter heading */}
      <h2
        id="lc-newsletter-heading"
        className="lc-newsletter__heading"
      >
        SIGN UP FOR LOUIS CLUVON UPDATES
      </h2>

      {/* SECTION 3: Newsletter description */}
      <p className="lc-newsletter__description">
        Get exclusive updates on the collection's launch,
        personalized communication and the House's latest news.
      </p>

      {/* SECTION 4: Visual placeholder from the Figma design.
          This isn't a working subscription control yet. */}
      <span className="lc-newsletter__subscribe">
        Subscribe
      </span>
    </section>
  );
}