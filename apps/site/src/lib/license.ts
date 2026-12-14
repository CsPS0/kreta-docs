/** A license as the site names it: SPDX names stay as they are. */
export function licenseName(license: string | null): string {
  if (license === null) return "nincs megadva";
  return license.startsWith("LicenseRef-") ? "egyedi licenc" : license;
}
