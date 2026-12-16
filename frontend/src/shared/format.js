export const money = (n) =>
  new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(Number(n || 0));
const dateFormat = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const shortDate = (s) => {
  const date = new Date(s + "T12:00:00");
  return Number.isNaN(date.getTime()) ? "Date pending" : dateFormat.format(date);
};
export const today = () => new Date().toLocaleDateString("sv-SE");
// Dates are local calendar days. Parsing them as UTC can move the birthday by a day.
export function ageOn(birth, day = today()) {
  if (!birth || !day || birth > day) return null;
  const year = Number(day.slice(0, 4));
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  // Match the planner's end-of-month rule for a 29 February anniversary.
  const birthday = birth.endsWith("02-29") && !leapYear ? "02-28" : birth.slice(5);
  return year - Number(birth.slice(0, 4)) - Number(day.slice(5) < birthday);
}
export const uid = () => crypto.randomUUID();
export const initials = (s) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
