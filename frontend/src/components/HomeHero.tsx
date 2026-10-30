// ============================================================
// FILE: frontend/src/components/HomeHero.tsx
// PURPOSE: Recreate the HERO + navigation from Claude's homepage.
// This is a visual component; no backend fetch is needed here.
// ============================================================

import { useState } from "react";
import "./HomeHero.css";
import { Link } from "react-router";

export default function HomeHero() {
  // Controls the temporary menu. Product/cart/account features come later.
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <section className="lc-hero" id="top" aria-label="Louis Cluvon campaign">
      {/* Original campaign photograph from Claude's exported design. */}
      <img
        className="lc-hero__photo"
        src="/media/homepage/campaign-hero.webp"
        alt="Four fashion models in tailored suits on a rain-soaked street"
      />

      {/* Gradient makes the white CTA/tagline readable over the photograph. */}
      <div className="lc-hero__gradient" aria-hidden="true" />

      {/* The navigation sits ON TOP of the campaign image. */}
      <header className="lc-nav">
        {/* Placeholder text; contact details/page will be added later. */}
        <span className="lc-nav__contact">Contact Us</span>

        <a className="lc-nav__brand" href="#top" aria-label="Louis Cluvon home">
          LOUIS CLUVON
        </a>

        <div className="lc-nav__actions">
          {/* Decorative until cart/search/account features are implemented. */}
          <span className="lc-nav__icon lc-nav__desktop-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="7.5" width="16" height="13" rx="2" />
              <path d="M9 7.5V6a3 3 0 0 1 6 0v1.5" />
            </svg>
          </span>
          <span className="lc-nav__icon lc-nav__desktop-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="12" cy="8" r="4" />
              <path d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5" />
            </svg>
          </span>
          <span className="lc-nav__icon lc-nav__desktop-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M16.5 16.5L20.5 20.5" />
            </svg>
          </span>

          {/* Unlike the static mockup, this menu button does something. */}
          <button
            className="lc-nav__menu-button"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="lc-hero-menu"
            onClick={() => setMenuOpen((previous) => !previous)}
          >
            <svg width="20" height="14" viewBox="0 0 20 14" fill="none"
              stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M0 1h20M0 7h20M0 13h20" />
            </svg>
            <span className="lc-nav__menu-label">Menu</span>
          </button>
        </div>
      </header>

      {/* Functional interim menu; links lead to existing areas of our page. */}
      {menuOpen && (
        <nav className="lc-hero__menu" id="lc-hero-menu" aria-label="Main menu">
          <a href="#top" onClick={() => setMenuOpen(false)}>Home</a>
          <Link
  to="/collections"
  onClick={() => setMenuOpen(false)}>
         Shop collection
        </Link>
        </nav>
      )}

      {/* Claude's original bottom-centered CTA and campaign tagline. */}
      <div className="lc-hero__bottom">
      <Link to="/collections" className="lc-hero__shop-button">
      Shop Now
      </Link>
        <p className="lc-hero__tagline">Mark your path with Louis Cluvon</p>
      </div>
    </section>
  );
}
