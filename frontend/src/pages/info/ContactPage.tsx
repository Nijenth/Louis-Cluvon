import { Link } from "react-router";

import InfoLayout from "../../components/InfoLayout";
import { CONTACT_EMAIL } from "../../content/services";

export default function ContactPage() {
  return (
    <InfoLayout
      eyebrow="Client Services"
      title="Contact Us"
      intro={<p>Our client advisors are happy to help with orders, sizing, services and anything else.</p>}
    >
      <section>
        <h2>Email</h2>
        <p>Write to us and we will reply within two working days.</p>
        <a className="lc-info__button" href={`mailto:${CONTACT_EMAIL}`}>
          Email {CONTACT_EMAIL}
        </a>
      </section>
      <section>
        <h2>About an order</h2>
        <p>
          Please include your order number (it starts with <strong>LC-</strong>). You can find it
          in <Link to="/account/orders">your orders</Link>.
        </p>
      </section>
      <section>
        <h2>Before you write</h2>
        <p>Many questions are already answered on these pages:</p>
        <div className="lc-info__links">
          <Link to="/faq">FAQs</Link>
          <Link to="/services">Services</Link>
          <Link to="/privacy">Privacy Policy</Link>
        </div>
      </section>
    </InfoLayout>
  );
}
