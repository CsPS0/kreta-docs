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
