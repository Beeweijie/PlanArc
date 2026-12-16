export function sortedFiles(files) {
  // Reversing first keeps newly created files first on a shared as-at date.
  return [...files]
    .reverse()
    .sort((a, b) => (b.as_of || "").localeCompare(a.as_of || ""));
}

export function libraryFiles(files) {
  const ordered = sortedFiles(files);
  const snapshots = ordered.filter(file => file.kind === "Actual");
  // Preserve date order, but put empty plans after populated plans on the same date.
  const plans = ordered.filter(file => file.kind === "Plan").sort((a,b) =>
    (b.as_of || "").localeCompare(a.as_of || "") ||
    Number(!a.records.length) - Number(!b.records.length));
  const byId = new Map(ordered.map(file => [file.id, file]));
  const hasVariations = plans.some(file => byId.get(file.copied_from)?.kind === "Plan");
  return {ordered, snapshots, plans, byId, hasVariations};
}

// A generic Compare action resumes only a pair that still belongs to this scope.
// Links from a specific file or meeting take priority over this preference.
function pairKey(clientId, caseId) {
  return "folio.comparison." + JSON.stringify([clientId, caseId || ""]);
}

export function rememberPair(clientId, caseId, ids) {
  if (!ids[0] || !ids[1] || ids[0] === ids[1]) return;
  try {
    sessionStorage.setItem(pairKey(clientId, caseId), JSON.stringify(ids));
  } catch { /* A selected pair still works without browser storage. */ }
}

export function previousPair(clientId, caseId, files) {
  try {
    const ids = JSON.parse(sessionStorage.getItem(pairKey(clientId, caseId)));
    if (Array.isArray(ids) && ids.length === 2 && ids[0] !== ids[1] &&
        ids.every(id => files.some(file => file.id === id))) return ids;
  } catch { /* Ignore unavailable storage or invalid bookmarks. */ }
  return null;
}

// Keeping the current strategy saves a Plan pinned to the selected Actual.
export function matchesDecision(choice, selected, other, rate) {
  if (!choice || !selected || !other) return false;
  const {plan, compared_file:compared, comparison_inflation_pct:savedRate} = choice;
  const keptActual = choice.kept_current && selected.kind === "Actual";
  const sameChoice = keptActual
    ? plan.copied_from === selected.id && plan.copied_version === selected.version
    : plan.id === selected.id && plan.version === selected.version;
  return sameChoice && compared?.id === other.id && compared.version === other.version &&
    (rate === "" || rate == null ? savedRate == null : savedRate != null && Number(rate) === Number(savedRate));
}

export function comparisonPair(files, current) {
  // A variation is most useful beside its immediate parent.
  const ordered = sortedFiles(files);
  const activeFile =
    current || ordered.find((f) => f.kind === "Plan") || ordered[0];
  if (!activeFile) return ["", ""];
  const others = ordered.filter((f) => f.id !== activeFile.id);
  if (activeFile.kind === "Plan") {
    const actuals = others.filter((f) => f.kind === "Actual");
    const baseline =
      others.find((f) => f.id === activeFile.copied_from) ||
      actuals.find((f) => f.as_of <= activeFile.as_of) ||
      actuals[0];
    if (baseline) return [baseline.id, activeFile.id];
  }
  const related = others.find(
    (f) => f.kind === "Plan" && f.copied_from === activeFile.id,
  );
  const candidate =
    related || others.find((f) => f.kind !== activeFile.kind) || others[0];
  return [activeFile.id, candidate?.id || ""];
}

export function fileTree(files) {
  const children = new Map(), seen = new Set(), rows = [];
  const ids = new Set(files.map(f => f.id));
  for (const file of files) {
    const parent = file.kind === "Plan" && ids.has(file.copied_from) ? file.copied_from : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(file);
  }
  function visit(file, depth) {
    if (seen.has(file.id)) return;
    seen.add(file.id);
    rows.push({file, depth});
    for (const child of children.get(file.id) || []) visit(child, depth + 1);
  }
  for (const root of children.get(null) || []) visit(root, 0);
  for (const file of files) visit(file, 0);
  return rows;
}
