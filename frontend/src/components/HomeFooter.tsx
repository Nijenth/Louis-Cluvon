// ============================================================
// FILE: frontend/src/components/HomeFooter.tsx
// PURPOSE: Site footer with customer-service and company links.
// ============================================================

import { Link } from "react-router";

import "./HomeFooter.css";

const customerService = [
  { label: "Contact Us", to: "/contact" },
  { label: "My Orders", to: "/account/orders" },
  { label: "Services", to: "/services" },
  { label: "FAQs", to: "/faq" },
  { label: "Email Unsubscribe", to: "/unsubscribe" },
];

const companyInformation = [
  { label: "About Louis Cluvon", to: "/about" },
  { label: "Code of Ethics", to: "/ethics" },
  { label: "Privacy Policy", to: "/privacy" },
  { label: "Cookie Policy", to: "/cookies" },
];

export default function HomeFooter() {
  return (
    <footer className="lc-footer">
      <div className="lc-footer__columns">
        <nav className="lc-footer__column" aria-labelledby="lc-footer-help">
          <h2 id="lc-footer-help">MAY WE HELP YOU?</h2>
          <ul>
            {customerService.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="lc-footer__column" aria-labelledby="lc-footer-company">
          <h2 id="lc-footer-company">THE COMPANY</h2>
          <ul>
            {companyInformation.map((item) => (
              <li key={item.to}>
                <Link to={item.to}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="lc-footer__brand" aria-hidden="true">
        LOUIS CLUVON
      </div>
    </footer>
  );
}
