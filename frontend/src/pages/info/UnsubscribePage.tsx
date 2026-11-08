import { unsubscribeFromNewsletter } from "../../api/newsletter";
import InfoLayout from "../../components/InfoLayout";
import NewsletterForm from "../../components/NewsletterForm";

export default function UnsubscribePage() {
  return (
    <InfoLayout
      eyebrow="Client Services"
      title="Email Unsubscribe"
      intro={<p>Enter the address you signed up with and we will stop sending Louis Cluvon updates to it.</p>}
    >
      <section>
        <NewsletterForm
          className="lc-info__unsubscribe"
          action={unsubscribeFromNewsletter}
          buttonLabel="Unsubscribe"
          busyLabel="Updating..."
          successMessage="Done. If that address was subscribed, it won't receive Louis Cluvon updates any more."
        />
      </section>
    </InfoLayout>
  );
}
