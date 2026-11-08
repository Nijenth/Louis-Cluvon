import { Link } from "react-router";

import InfoLayout from "../../components/InfoLayout";

export default function FaqPage() {
  return (
    <InfoLayout eyebrow="Client Services" title="Frequently Asked Questions">
      <section>
        <h2>Orders and payment</h2>
        <dl className="lc-info__faq">
          <dt>Is this a real shop?</dt>
          <dd>
            Louis Cluvon is a demonstration store. Payments run in Stripe test mode, so no real
            money is taken and no goods are shipped. See <Link to="/about">About Louis Cluvon</Link>.
          </dd>
          <dt>How does checkout work?</dt>
          <dd>
            When you place an order we reserve your pieces and take you to Stripe's secure payment
            page. Once Stripe confirms payment, your order shows as <em>Paid — confirmed</em>.
          </dd>
          <dt>How long are items reserved?</dt>
          <dd>
            Unpaid orders hold their stock for a limited time, shown on the order page. If payment
            isn't completed in time the order is cancelled and the pieces return to stock.
          </dd>
          <dt>Where can I see my orders?</dt>
          <dd>
            In <Link to="/account/orders">Your Orders</Link> once you are signed in.
          </dd>
          <dt>Do you store my card details?</dt>
          <dd>No. Card details are entered on Stripe's page and never reach our servers.</dd>
        </dl>
      </section>
      <section>
        <h2>Your account</h2>
        <dl className="lc-info__faq">
          <dt>Do I need an account to shop?</dt>
          <dd>
            You can fill a bag without one. To check out, <Link to="/register">create an account</Link>{" "}
            or <Link to="/login">sign in</Link>; your bag comes with you.
          </dd>
          <dt>How do I change my delivery address?</dt>
          <dd>
            Manage saved addresses in your <Link to="/account/addresses">address book</Link>.
          </dd>
          <dt>How do I stop newsletter emails?</dt>
          <dd>
            Use the <Link to="/unsubscribe">unsubscribe page</Link>.
          </dd>
        </dl>
      </section>
      <section>
        <h2>Still need help?</h2>
        <Link className="lc-info__button" to="/contact">
          Contact Us
        </Link>
      </section>
    </InfoLayout>
  );
}
