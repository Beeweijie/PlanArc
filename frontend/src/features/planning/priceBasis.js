export function comparisonBasis(files, annualRate) {
  const dates = files.map(f => f.as_of);
  if (!dates.every(Boolean)) return null;
  const latest = [...dates].sort().at(-1);
  if (dates.every(d => d === latest)) return {date:latest, factors:dates.map(() => 1)};
  if (annualRate === "" || annualRate == null) return null;
  const rate = Number(annualRate);
  if (!Number.isFinite(rate) || rate <= -100 || rate > 100) return null;
  const factors = dates.map(date => (1 + rate / 100) ** ((Date.parse(latest) - Date.parse(date)) / (86400000 * 365.2425)));
  return factors.every(v => Number.isFinite(v) && v > 0) ? {date:latest, factors} : null;
}
