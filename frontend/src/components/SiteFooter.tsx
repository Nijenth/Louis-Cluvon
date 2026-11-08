// ============================================================
// FILE: frontend/src/components/SiteFooter.tsx
// PURPOSE: Slim footer for every page except the homepage,
// which has its own large footer.
// ============================================================

import { Link } from "react-router";

import "./SiteFooter.css";

const LINKS = [
  { label: "Contact Us", to: "/contact" },
  { label: "Services", to: "/services" },
  { label: "FAQs", to: "/faq" },
  { label: "About", to: "/about" },
  { label: "Privacy", to: "/privacy" },
  { label: "Cookies", to: "/cookies" },
];

export default function SiteFooter() {
  return (
    <footer className="lc-site-footer">
      <nav aria-label="Footer">
        {LINKS.map((link) => (
          <Link key={link.to} to={link.to}>
            {link.label}
          </Link>
        ))}
      </nav>
      <p>LOUIS CLUVON</p>
    </footer>
  );
}
