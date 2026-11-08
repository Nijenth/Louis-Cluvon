// ============================================================
// FILE: frontend/src/pages/NotFoundPage.tsx
// PURPOSE: Shown for any address the storefront doesn't know.
// ============================================================

import { Link } from "react-router";

import InfoLayout from "../components/InfoLayout";

type NotFoundPageProps = {
  title?: string;
  message?: string;
};

export default function NotFoundPage({
  title = "Page Not Found",
  message = "The page you're looking for doesn't exist or has moved.",
}: NotFoundPageProps) {
  return (
    <InfoLayout eyebrow="404" title={title} intro={<p>{message}</p>}>
      <section>
        <div className="lc-info__links">
          <Link className="lc-info__button" to="/collections">
            Shop the Collection
          </Link>
          <Link className="lc-info__button" to="/">
            Home
          </Link>
        </div>
      </section>
    </InfoLayout>
  );
}
