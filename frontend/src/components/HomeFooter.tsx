// ============================================================
// FILE: frontend/src/components/HomeFooter.tsx
//
// PURPOSE:
// Display the Louis Cluvon footer from our Figma design.
//
// The informational pages will be connected later.
// ============================================================

import "./HomeFooter.css";

// SECTION 1: Customer service items.
const customerService = [
  "Contact Us",
  "My Order",
  "Email Unsubscribe",
  "FAQs",
];

// SECTION 2: Company information items.
const companyInformation = [
  "About Louis Cluvon",
  "Code of Ethics",
  "Privacy Policy",
  "Cookie Policy",
  "Cookie Settings",
];

// SECTION 3: Footer component.
export default function HomeFooter() {
  return (
    <footer className="lc-footer">

      {/* SECTION 4: Information columns */}
      <div className="lc-footer__columns">

        {/* Customer service column */}
        <div className="lc-footer__column">
          <h2>MAY WE HELP YOU?</h2>

          <ul>
            {customerService.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        {/* Company information column */}
        <div className="lc-footer__column">
          <h2>THE COMPANY</h2>

          <ul>
            {companyInformation.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

      </div>

      {/* SECTION 5: Large brand wordmark */}
      <div className="lc-footer__brand">
        LOUIS CLUVON
      </div>

    </footer>
  );
}