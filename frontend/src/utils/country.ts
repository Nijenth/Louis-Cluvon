// Turns an ISO country code ("IN") into its English name ("India").
// Falls back to the code if the browser doesn't know it.
const names = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  try {
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
