// ============================================================
// FILE: frontend/src/pages/admin/AdminLoginPage.tsx
// PURPOSE: Staff sign-in at /admin/login, separate from the
// customer sign-in. Staff accounts are made from the command line
// (npm run staff:create), so there is no sign-up link here.
// ============================================================

import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";

import { getStaffMember, staffSignIn } from "../../api/admin";
import { usePageTitle } from "../../utils/usePageTitle";
import "../LoginPage.css";
import "./admin.css";

export default function AdminLoginPage() {
  usePageTitle("Staff Sign In");
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in as staff: go straight to the dashboard.
  const [alreadySignedIn, setAlreadySignedIn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const staff = await getStaffMember();
        if (!cancelled && staff) setAlreadySignedIn(true);
      } catch {
        // Show the form; signing in will report any real problem.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await staffSignIn({ email: email.trim(), password });
      setPassword("");
      navigate("/admin/orders", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in.");
      setIsSubmitting(false);
    }
  }

  if (alreadySignedIn) {
    return <Navigate to="/admin/orders" replace />;
  }

  return (
    <main className="lc-auth-page lc-admin-login">
      <section className="lc-auth-container">
        <div className="lc-auth-intro">
          <p className="lc-auth-eyebrow">LOUIS CLUVON · STAFF</p>
          <h1>Staff Sign In</h1>
          <p className="lc-auth-description">For store staff only. Customers sign in on the shop.</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="lc-auth-field">
            <label htmlFor="lc-staff-email">Email Address</label>
            <input
              id="lc-staff-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
              maxLength={254}
              disabled={isSubmitting}
            />
          </div>

          <div className="lc-auth-field">
            <label htmlFor="lc-staff-password">Password</label>
            <input
              id="lc-staff-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              maxLength={128}
              disabled={isSubmitting}
            />
          </div>

          {error && (
            <p className="lc-auth-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="lc-auth-submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing In..." : "Sign In"}
          </button>
        </form>
      </section>
    </main>
  );
}
