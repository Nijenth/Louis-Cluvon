/**
 * ============================================================
 * FILE: frontend/src/pages/RegisterPage.tsx
 *
 * PURPOSE:
 * Allow new Louis Cluvon customers to create an account.
 *
 * SECURITY:
 * - Validate password confirmation before submission.
 * - Express performs the authoritative validation.
 * - Never store passwords in localStorage.
 * - Registration does not automatically sign in.
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";

import { registerUser } from "../api/auth";
import { useAuth } from "../auth/AuthContext";

// Reuse the existing luxury authentication design.
import "./LoginPage.css";
import { usePageTitle } from "../utils/usePageTitle";

// ============================================================
// SECTION 2: REGISTRATION COMPONENT
// ============================================================

export default function RegisterPage() {
  usePageTitle("Create Account");
  const { user, isLoading } = useAuth();
  // SECTION 2.1: CUSTOMER INPUT
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // SECTION 2.2: REQUEST STATE
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // SECTION 2.3: SUCCESSFUL REGISTRATION
  const [registeredEmail, setRegisteredEmail] =
    useState<string | null>(null);

  // ==========================================================
  // SECTION 3: HANDLE CUSTOMER REGISTRATION
  // ==========================================================

  async function handleRegister(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (isSubmitting) return;

    setError(null);

    // SECTION 3.1: VERIFY PASSWORD CONFIRMATION
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    // SECTION 3.2: VALIDATE PASSWORD LENGTH
    if (password.length < 12 || password.length > 128) {
      setError("Password must contain 12 to 128 characters.");
      return;
    }

    setIsSubmitting(true);

    try {
      // SECTION 3.3: SEND DETAILS TO EXPRESS
      const response = await registerUser({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
      });

      // SECTION 3.4: STORE SAFE SUCCESS INFORMATION
      setRegisteredEmail(response.user.email);

      // Clear sensitive input.
      setPassword("");
      setConfirmPassword("");

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create account.",
      );

    } finally {
      setIsSubmitting(false);
    }
  }

  // ==========================================================
  // SECTION 4: RENDER REGISTRATION PAGE
  // ==========================================================

  // Someone already signed in goes to their account; they would
  // need to sign out before creating another one.
  if (!isLoading && user) {
    return <Navigate to="/account" replace />;
  }

  return (
    <main className="lc-auth-page">
      <section className="lc-auth-container">

        {/* SECTION 4.1: BRAND INTRODUCTION */}
        <div className="lc-auth-intro">
          <p className="lc-auth-eyebrow">
            LOUIS CLUVON
          </p>

          <h1>
            {registeredEmail
              ? "Account Created"
              : "Create Account"}
          </h1>

          <p className="lc-auth-description">
            {registeredEmail
              ? "Your account has been created successfully."
              : "Join Louis Cluvon to begin your experience."}
          </p>
        </div>

        {/* ==================================================
            SECTION 4.2: SUCCESSFUL REGISTRATION
            ================================================== */}

        {registeredEmail ? (
          <div className="lc-auth-success" role="status">
            <p>
              Account created for{" "}
              <strong>{registeredEmail}</strong>
            </p>

            <p>
              Sign in to access your new account.
            </p>

            <Link to="/login" className="lc-auth-submit">
              Continue to Sign In
            </Link>
          </div>
        ) : (

          /* ==================================================
             SECTION 4.3: REGISTRATION FORM
             ================================================== */

          <form onSubmit={handleRegister}>

            {/* CUSTOMER NAME */}
            <div className="lc-auth-field">
              <label htmlFor="lc-register-name">
                Name
              </label>

              <input
                id="lc-register-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(event) =>
                  setDisplayName(event.target.value)
                }
                maxLength={80}
                placeholder="Enter your name"
                disabled={isSubmitting}
              />
            </div>

            {/* EMAIL ADDRESS */}
            <div className="lc-auth-field">
              <label htmlFor="lc-register-email">
                Email Address
              </label>

              <input
                id="lc-register-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                maxLength={254}
                placeholder="Enter your email"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* PASSWORD */}
            <div className="lc-auth-field">
              <label htmlFor="lc-register-password">
                Password
              </label>

              <input
                id="lc-register-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                minLength={12}
                maxLength={128}
                placeholder="At least 12 characters"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* CONFIRM PASSWORD */}
            <div className="lc-auth-field">
              <label htmlFor="lc-register-confirm">
                Confirm Password
              </label>

              <input
                id="lc-register-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
                minLength={12}
                maxLength={128}
                placeholder="Re-enter your password"
                required
                disabled={isSubmitting}
              />
            </div>

            {/* VALIDATION OR SERVER ERROR */}
            {error && (
              <p className="lc-auth-error" role="alert">
                {error}
              </p>
            )}

            {/* CREATE ACCOUNT BUTTON */}
            <button
              type="submit"
              className="lc-auth-submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Creating Account..."
                : "Create Account"}
            </button>

          </form>
        )}

        {/* SECTION 4.4: NAVIGATION */}
        <div className="lc-auth-footer">
          <p>
            Already have an account?{" "}
            <Link to="/login">Sign In</Link>
          </p>
        </div>

      </section>
    </main>
  );
}