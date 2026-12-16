export const routes = {
  workspace: "Workspace",
  clients: "Clients",
  meetings: "Meetings",
  overview: "Client overview",
  cases: "Cases",
  decisions: "Decisions",
  file: "Financial file",
  compare: "Compare files",
};

// Changing clients already loads a new snapshot. Within a client, refresh on
// entry to a page or record, but keep in-page editors and comparisons mounted.
export function needsClientRefresh(from, to) {
  if (!to.clientId || from.clientId !== to.clientId) return false;
  if (from.page !== to.page || from.caseId !== to.caseId) return true;
  return (to.page === "meetings" || to.page === "file") && from.fileId !== to.fileId;
}

// Carry a single, scoped return destination across file tabs and reloads.
export function caseOrigin(loc, page, caseId, fileId) {
  if (!caseId || (loc.caseId && caseId !== loc.caseId)) return "";
  if (page !== "file" && page !== "compare") return "";
  if (loc.page === "meetings" && loc.fileId) return "meeting:" + loc.fileId;
  if (page === "file" && !fileId) return "";
  if (loc.page === "overview" && !loc.caseId) return "client";
  if (loc.page === "file") {
    if (loc.from?.startsWith("meeting:")) return loc.from;
    if (!loc.fileId) return "";
    return page === "file" ? loc.from || "" : "file:" + loc.fileId;
  }
  if (loc.page === "compare" && page === "compare") return loc.from || "";
  if (["overview", "decisions", "compare"].includes(loc.page)) return loc.page;
  return "";
}

export function routeHash(page, id, fileId, rightId, caseId, from = "") {
  // A draft comparison may have just the right side filled.
  const path = page === "compare" && rightId && !fileId
    ? [page, id, "", rightId].join("/")
    : [page, id, fileId, rightId].filter(Boolean).join("/");
  if (!caseId) return path;
  const query = "case=" + encodeURIComponent(caseId) + (from ? "&from=" + encodeURIComponent(from) : "");
  return path + (path.includes("?") ? "&" : "?") + query;
}

export function route() {
  const [path, query] = location.hash.slice(1).split("?");
  const [requested, clientId, fileId, rightId] = path.split("/");
  const params = new URLSearchParams(query);
  const type = requested === "file" && rightId && params.get("type");
  // Old client-wide library bookmarks now open the case directory.
  const page = !params.get("case") && ((requested === "file" && !fileId) || requested === "decisions")
    ? "cases" : requested;
  const favouriteList = page === "clients" && clientId === "favourites" && !fileId;
  const global = page === "workspace" || page === "clients" || page === "meetings";
  return {
    from: params.get("case") ? params.get("from") || "" : "",
    caseId: clientId && ["overview", "file", "meetings", "compare", "decisions"].includes(page)
      ? params.get("case") || "" : "",
    page: Object.hasOwn(routes, page) && (global || clientId) ? page : "clients",
    clientId: favouriteList ? "" : clientId || "",
    fileId: favouriteList ? "favourites" : fileId || "",
    rightId: type ? rightId + "?" + new URLSearchParams({type}) : rightId || "",
  };
}
