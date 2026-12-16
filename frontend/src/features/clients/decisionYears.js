// Use both frozen plans. A goal can exist only on the unselected side.
export function decisionYears(files, reports) {
  const years = new Set([1]);
  for (const file of files) {
    const settings = file.planning?.retirement;
    if (Number(settings?.one_off) > 0) years.add(2);
    for (const goal of settings?.goals || []) {
      const start = Number(goal.start_year);
      const end = start + Number(goal.duration) - 1;
      years.add(start);
      years.add(end);
      years.add(end + 1);
    }
  }
  const limit = Math.max(0, ...reports.map(r => r?.rows?.length || 0));
  return [...years].filter(y => Number.isInteger(y) && y > 0 && y <= limit).sort((a,b) => a - b);
}

export function budgetAtYear(report, year) {
  const row = report?.rows?.[year - 1];
  if (row?.target == null || !(Number(row.spending_price_factor) > 0)) return null;
  return Number(row.target) / Number(row.spending_price_factor);
}
