// ============================================================
// FILE: frontend/src/components/HomeNewsletter.tsx
// PURPOSE: Newsletter sign-up on the homepage. Sign-ups are
// stored by the API; no emails are sent yet.
// ============================================================

import { Link } from "react-router";

import { subscribeToNewsletter } from "../api/newsletter";
import NewsletterForm from "./NewsletterForm";
import "./HomeNewsletter.css";

export default function HomeNewsletter() {
  return (
    <section className="lc-newsletter" aria-labelledby="lc-newsletter-heading">
      <h2 id="lc-newsletter-heading" className="lc-newsletter__heading">
        SIGN UP FOR LOUIS CLUVON UPDATES
      </h2>

      <p className="lc-newsletter__description">
        Get exclusive updates on the collection's launch,
        personalized communication and the House's latest news.
      </p>

      <NewsletterForm
        className="lc-newsletter__form"
        action={subscribeToNewsletter}
        buttonLabel="Subscribe"
        busyLabel="Subscribing..."
        successMessage="Thank you. You're on the list for Louis Cluvon updates."
      />

      <p className="lc-newsletter__legal">
        You can <Link to="/unsubscribe">unsubscribe</Link> at any time. See our{" "}
        <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </section>
  );
}
