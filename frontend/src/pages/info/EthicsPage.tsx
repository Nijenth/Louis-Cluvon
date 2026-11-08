import InfoLayout from "../../components/InfoLayout";

export default function EthicsPage() {
  return (
    <InfoLayout
      eyebrow="The Company"
      title="Code of Ethics"
      intro={<p>The principles this house is built on, in the store and behind it.</p>}
    >
      <section>
        <h2>Honesty with customers</h2>
        <p>
          Prices, availability and totals come from our system, not from guesswork. We say clearly
          when something is not available, and we never charge for an order we cannot fulfil.
        </p>
      </section>
      <section>
        <h2>Respect for your data</h2>
        <p>
          We collect only what an order needs, never see your card details, and do not sell
          personal information. Our Privacy Policy explains exactly what we keep.
        </p>
      </section>
      <section>
        <h2>Transparency about technology</h2>
        <p>
          Our campaign imagery is created with artificial intelligence, and we say so wherever it
          appears.
        </p>
      </section>
      <section>
        <h2>Accessibility</h2>
        <p>
          The store is built to work with a keyboard and screen readers. If something gets in your
          way, please tell us.
        </p>
      </section>
    </InfoLayout>
  );
}
