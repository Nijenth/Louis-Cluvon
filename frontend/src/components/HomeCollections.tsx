// ============================================================
// FILE: frontend/src/components/HomeCollections.tsx
// PURPOSE: Display Claude's editorial introduction and
// the Women's / Men's Fashion campaign sections.
// ============================================================

import { Link } from "react-router";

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
        <Link className="lc-collections__item" to="/collections?department=WOMEN">
          <img
            src="/media/homepage/womens-fashion.webp"
            alt=""
          />

          <p>Women’s Fashion</p>
        </Link>

        {/* Men's Fashion */}
        <Link className="lc-collections__item" to="/collections?department=MEN">
          <img
            src="/media/homepage/mens-fashion.webp"
            alt=""
          />

          <p>Men’s Fashion</p>
        </Link>
      </div>
    </section>
  );
}