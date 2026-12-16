// Use the same rates as the frozen reports unless explicitly stress testing.
export const savedChartMode = "base";

export function previewOnly(files, mode) {
  return mode === "none" && files.some(file => {
    const r = file?.planning?.retirement;
    return r && (r.annual_target != null || r.goals?.length) &&
      (r.inflation_pct == null || Number(r.inflation_pct) !== 0);
  });
}

export function chartProjection(file, mode) {
  if (!file || mode !== "none" || !file.planning?.retirement) return file;
  const {planning} = file;
  return {...file, planning:{...planning, retirement:{...planning.retirement, inflation_pct:0}}};
}
