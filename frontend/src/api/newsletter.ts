// ============================================================
// FILE: frontend/src/api/newsletter.ts
// PURPOSE: Newsletter sign-up and opt-out.
// ============================================================

async function post(path: string, email: string): Promise<void> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });

  if (!response.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const data: unknown = await response.json();
      if (typeof data === "object" && data !== null && "error" in data && typeof data.error === "string") {
        message = data.error;
      }
    } catch {
      // Keep the generic message.
    }
    throw new Error(message);
  }
}

export function subscribeToNewsletter(email: string): Promise<void> {
  return post("/api/newsletter/subscribe", email);
}

export function unsubscribeFromNewsletter(email: string): Promise<void> {
  return post("/api/newsletter/unsubscribe", email);
}
