import { Link } from "react-router";

import InfoLayout from "../../components/InfoLayout";
import { CONTACT_EMAIL } from "../../content/services";

export default function PrivacyPage() {
  return (
    <InfoLayout
      eyebrow="The Company"
      title="Privacy Policy"
      intro={
        <>
          <p>This policy explains what Louis Cluvon stores about you and why.</p>
          <p>Last updated 8 November 2026.</p>
        </>
      }
    >
      <section>
        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Your account:</strong> name, email address, and your password in hashed form
            (we cannot read it).
          </li>
          <li>
            <strong>Saved addresses</strong> you add to your address book.
          </li>
          <li>
            <strong>Your bag and orders:</strong> the items, prices and delivery address of each
            order.
          </li>
          <li>
            <strong>Newsletter:</strong> your email address and when you subscribed or
            unsubscribed, if you signed up.
          </li>
        </ul>
      </section>
      <section>
        <h2>Payments</h2>
        <p>
          Payments are handled by Stripe. You enter card details on Stripe's page; we never receive
          them. Stripe tells us whether a payment succeeded. Stripe's own privacy policy applies to
          what you give them.
        </p>
      </section>
      <section>
        <h2>Other services</h2>
        <p>
          Our typefaces are loaded from Google Fonts, so your browser contacts Google when pages
          load. We do not use advertising or analytics trackers.
        </p>
      </section>
      <section>
        <h2>Cookies</h2>
        <p>
          We use two cookies, both needed for the store to work. See the{" "}
          <Link to="/cookies">Cookie Policy</Link>.
        </p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          You can update your name and addresses in <Link to="/account">your account</Link>, and{" "}
          <Link to="/unsubscribe">unsubscribe</Link> from the newsletter at any time. To ask for a
          copy of your data or for your account to be deleted, email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </section>
    </InfoLayout>
  );
}
