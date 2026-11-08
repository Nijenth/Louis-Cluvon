// ============================================================
// FILE: frontend/src/components/HomeServices.tsx
// PURPOSE: Display the three service cards from your
// original Louis Cluvon Figma homepage.
// ============================================================

import { Link } from "react-router";

import { SERVICES } from "../content/services";
import "./HomeServices.css";

// SECTION 2: Display the services section.
export default function HomeServices() {
  return (
    <section
      className="lc-services"
      aria-labelledby="lc-services-heading"
    >
      {/* SECTION 3: Section heading */}
      <h2
        className="lc-services__heading"
        id="lc-services-heading"
      >
        Louis Cluvon Services
      </h2>

      {/* SECTION 4: Render the three service cards */}
      <div className="lc-services__grid">
        {SERVICES.map((service) => (
          <Link
            className="lc-services__card"
            key={service.id}
            to={`/services#${service.id}`}
          >
            <img
              className="lc-services__image"
              src={service.image}
              alt=""
              width={312}
              height={316}
              loading="lazy"
            />

            <h3 className="lc-services__title">
              {service.title}
            </h3>
          </Link>
        ))}
      </div>
    </section>
  );
}