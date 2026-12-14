const MONTHS = [
  "január", "február", "március", "április", "május", "június",
  "július", "augusztus", "szeptember", "október", "november", "december",
];

/** "2022. november 7." for "2022-11-07", "2022. november" for "2022-11", "2022" for "2022". */
export function huDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (month === undefined) return date;
  const name = `${year}. ${MONTHS[Number(month) - 1]}`;
  return day === undefined ? name : `${name} ${Number(day)}.`;
}

/** Days whose ordinal has back vowels: "másodikán", but "tizennegyedikén". */
const BACK_VOWEL_DAYS = [2, 3, 6, 8, 13, 16, 18, 20, 23, 26, 28, 30];

/** "2026. december 14-én" for "2026-12-14". Only for whole dates. */
export function huOnDay(date: string): string {
  const day = Number(date.slice(8));
  const ending = day === 1 ? "jén" : BACK_VOWEL_DAYS.includes(day) ? "án" : "én";
  return `${huDate(date).slice(0, -1)}-${ending}`;
}
