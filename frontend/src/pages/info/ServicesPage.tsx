import InfoLayout from "../../components/InfoLayout";
import { CONTACT_EMAIL, SERVICES } from "../../content/services";

export default function ServicesPage() {
  return (
    <InfoLayout
      eyebrow="Louis Cluvon"
      title="Services"
      intro={<p>Each service is arranged personally by a client advisor. Write to us and we will take care of the rest.</p>}
    >
      {SERVICES.map((service) => (
        <section key={service.id} id={service.id} aria-labelledby={`${service.id}-title`}>
          <div className="lc-info__service">
            <img src={service.image} alt="" loading="lazy" width={312} height={316} />
            <div>
              <h2 id={`${service.id}-title`}>{service.title}</h2>
              <p>
                <strong>{service.summary}</strong>
              </p>
              {service.details.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <a
                className="lc-info__button"
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(service.title)}`}
              >
                Contact us to arrange
              </a>
            </div>
          </div>
        </section>
      ))}
    </InfoLayout>
  );
}
