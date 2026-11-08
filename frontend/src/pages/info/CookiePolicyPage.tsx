import InfoLayout from "../../components/InfoLayout";

export default function CookiePolicyPage() {
  return (
    <InfoLayout
      eyebrow="The Company"
      title="Cookie Policy"
      intro={
        <p>
          Louis Cluvon uses only the two cookies the store needs to work. There are no advertising
          or analytics cookies, so there is nothing to opt out of.
        </p>
      }
    >
      <section>
        <h2>The cookies we set</h2>
        <table className="lc-info__table">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Purpose</th>
              <th scope="col">Lasts</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>lc_auth</td>
              <td>Keeps you signed in.</td>
              <td>7 days, or until you sign out</td>
            </tr>
            <tr>
              <td>lc_guest_cart</td>
              <td>Remembers your bag before you sign in.</td>
              <td>7 days</td>
            </tr>
          </tbody>
        </table>
        <p>
          Both are only sent to our own server and cannot be read by scripts on the page. You can
          delete them in your browser settings at any time; you will be signed out and a guest bag
          will be emptied.
        </p>
      </section>
    </InfoLayout>
  );
}
