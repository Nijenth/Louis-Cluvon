// ============================================================
// FILE: frontend/src/components/HomeHero.tsx
// PURPOSE: Homepage hero and navigation. The header icons and
// menu use the same bag count and sign-in state as SiteHeader.
// ============================================================

import { useEffect, useState } from "react";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";
import { useCart } from "../cart/CartContext";
import "./HomeHero.css";

export default function HomeHero() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const { itemCount } = useCart();
  const closeMenu = () => setMenuOpen(false);

  // Escape closes the menu, like other site menus.
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const bagLabel = itemCount ? `Shopping bag, ${itemCount} items` : "Shopping bag";
  const accountPath = user ? "/account" : "/login";
  const accountLabel = user ? "Your account" : "Sign in";

  return (
    <section className="lc-hero" id="top" aria-label="Louis Cluvon campaign">
      <h1 className="lc-visually-hidden">Louis Cluvon</h1>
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
        <Link className="lc-nav__contact" to="/contact">Contact Us</Link>

        <a className="lc-nav__brand" href="#top" aria-label="Louis Cluvon home">
          LOUIS CLUVON
        </a>

        <div className="lc-nav__actions">
          <Link className="lc-nav__icon lc-nav__desktop-icon" to="/bag" aria-label={bagLabel}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="7.5" width="16" height="13" rx="2" />
              <path d="M9 7.5V6a3 3 0 0 1 6 0v1.5" />
            </svg>
            {itemCount ? <span className="lc-nav__badge" aria-hidden="true">{itemCount}</span> : null}
          </Link>
          <Link className="lc-nav__icon lc-nav__desktop-icon" to={accountPath} aria-label={accountLabel}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="12" cy="8" r="4" />
              <path d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5" />
            </svg>
          </Link>
          <Link
            className="lc-nav__icon lc-nav__desktop-icon"
            to="/collections"
            state={{ focusSearch: true }}
            aria-label="Search the collection"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"
              stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M16.5 16.5L20.5 20.5" />
            </svg>
          </Link>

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

      {menuOpen && (
        <nav className="lc-hero__menu" id="lc-hero-menu" aria-label="Main menu">
          <Link to="/collections" onClick={closeMenu}>Shop All</Link>
          <Link to="/collections?department=WOMEN" onClick={closeMenu}>Women</Link>
          <Link to="/collections?department=MEN" onClick={closeMenu}>Men</Link>
          <Link to="/collections?department=LEATHER_GOODS" onClick={closeMenu}>Leather Goods</Link>
          <Link to="/collections" state={{ focusSearch: true }} onClick={closeMenu}>Search</Link>
          <span className="lc-hero__menu-divider" aria-hidden="true" />
          <Link to="/bag" onClick={closeMenu}>Bag{itemCount ? ` (${itemCount})` : ""}</Link>
          <Link to={accountPath} onClick={closeMenu}>{user ? "Account" : "Sign In"}</Link>
          {user && <Link to="/account/orders" onClick={closeMenu}>Orders</Link>}
          <span className="lc-hero__menu-divider" aria-hidden="true" />
          <Link to="/services" onClick={closeMenu}>Services</Link>
          <Link to="/contact" onClick={closeMenu}>Contact Us</Link>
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
