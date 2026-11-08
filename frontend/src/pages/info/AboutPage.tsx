import { Link } from "react-router";

import InfoLayout from "../../components/InfoLayout";

export default function AboutPage() {
  return (
    <InfoLayout
      eyebrow="The Company"
      title="About Louis Cluvon"
      intro={<p>Louis Cluvon is a fictional fashion house: tailoring, leather goods and ready-to-wear, imagined in New York.</p>}
    >
      <section>
        <h2>A demonstration store</h2>
        <p>
          This site is a full-stack portfolio project. Everything works as a real shop would: the
          catalogue, bag, accounts, address book, stock reservations and checkout. Payments run in
          Stripe test mode, so no real money is taken and nothing is shipped.
        </p>
        <p>The campaign photography was created with artificial intelligence.</p>
      </section>
      <section>
        <h2>Explore</h2>
        <div className="lc-info__links">
          <Link to="/collections">The collection</Link>
          <Link to="/services">Services</Link>
          <Link to="/ethics">Code of Ethics</Link>
        </div>
      </section>
    </InfoLayout>
  );
}
