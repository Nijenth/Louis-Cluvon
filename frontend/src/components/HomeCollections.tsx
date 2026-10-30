// ============================================================
// FILE: frontend/src/components/HomeCollections.tsx
// PURPOSE: Display Claude's editorial introduction and
// the Women's / Men's Fashion campaign sections.
// ============================================================

import "./HomeCollections.css";

export default function HomeCollections() {
  return (
    <section
      className="lc-collections"
      aria-label="Explore Louis Cluvon collections"
    >
      {/* SECTION 1: Editorial introduction from the design */}
      <div className="lc-collections__intro">
        <p>
          The new campaign unfolds across New York through
          images created by Artificial Intelligence.
        </p>
      </div>

      {/* SECTION 2: Two campaign images side by side */}
      <div className="lc-collections__grid">

        {/* Women's Fashion */}
        <div className="lc-collections__item">
          <img
            src="/media/homepage/womens-fashion.webp"
            alt="Louis Cluvon women's fashion campaign"
          />

          <p>Women’s Fashion</p>
        </div>

        {/* Men's Fashion */}
        <div className="lc-collections__item">
          <img
            src="/media/homepage/mens-fashion.webp"
            alt="Louis Cluvon men's fashion campaign"
          />

          <p>Men’s Fashion</p>
        </div>
      </div>
    </section>
  );
}