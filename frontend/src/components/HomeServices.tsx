// ============================================================
// FILE: frontend/src/components/HomeServices.tsx
// PURPOSE: Display the three service cards from your
// original Louis Cluvon Figma homepage.
// ============================================================

import "./HomeServices.css";

// SECTION 1: Define our service information.
// These image files already came with the homepage asset kit.
const services = [
  {
    title: "Collect in Store",
    image: "/media/homepage/collect-in-store.webp",
  },
  {
    title: "Personalization",
    image: "/media/homepage/personalization.webp",
  },
  {
    title: "Book an Appointment",
    image: "/media/homepage/book-appointment.webp",
  },
];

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
        {services.map((service) => (
          <article
            className="lc-services__card"
            key={service.title}
          >
            <img
              className="lc-services__image"
              src={service.image}
              alt={`${service.title} at Louis Cluvon`}
              width={312}
              height={316}
              loading="lazy"
            />

            <h3 className="lc-services__title">
              {service.title}
            </h3>
          </article>
        ))}
      </div>
    </section>
  );
}