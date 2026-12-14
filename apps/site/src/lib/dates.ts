const MONTHS = [
  "január", "február", "március", "április", "május", "június",
  "július", "augusztus", "szeptember", "október", "november", "december",
];

/** "2022-11" -> "2022. november", "2026-12-03" -> "2026. december 3." */
export function huDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  if (month === undefined) return iso;
  return `${year}. ${MONTHS[Number(month) - 1]}${day === undefined ? "" : ` ${Number(day)}.`}`;
}
