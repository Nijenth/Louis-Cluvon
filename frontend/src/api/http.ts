// ============================================================
// FILE: frontend/src/api/http.ts
// PURPOSE: Shared error type for API calls.
//
// Keeps the HTTP status so pages can tell "not found" (404) from
// "out of stock" (409) or "signed out" (401), and carries the
// API's own { error } message when there is one.
// ============================================================

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// Throws ApiError for a non-2xx response; returns the parsed JSON.
export async function readJsonResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON error pages fall through to the fallback message.
  }

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : fallbackMessage;
    throw new ApiError(response.status, message);
  }

  return data as T;
}
