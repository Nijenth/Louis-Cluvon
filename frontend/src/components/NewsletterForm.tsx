// ============================================================
// FILE: frontend/src/components/NewsletterForm.tsx
// PURPOSE: One email field and a button, used for both
// subscribing (homepage) and opting out (Unsubscribe page).
// ============================================================

import { useId, useState, type FormEvent } from "react";

import "./NewsletterForm.css";

type NewsletterFormProps = {
  action: (email: string) => Promise<void>;
  buttonLabel: string;
  busyLabel: string;
  successMessage: string;
  className?: string;
};

export default function NewsletterForm({
  action,
  buttonLabel,
  busyLabel,
  successMessage,
  className,
}: NewsletterFormProps) {
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setState("busy");
    try {
      await action(email);
      setState("done");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <p className={`${className ?? ""} lc-newsletter-form__done`} role="status">
        {successMessage}
      </p>
    );
  }

  return (
    <form className={`${className ?? ""} lc-newsletter-form`} onSubmit={(e) => void handleSubmit(e)} noValidate>
      <label className="lc-newsletter-form__label" htmlFor={inputId}>
        Email address
      </label>
      <div className="lc-newsletter-form__row">
        <input
          id={inputId}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="Email address"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
        />
        <button type="submit" disabled={state === "busy" || email.trim() === ""}>
          {state === "busy" ? busyLabel : buttonLabel}
        </button>
      </div>
      {error && (
        <p id={`${inputId}-error`} className="lc-newsletter-form__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
