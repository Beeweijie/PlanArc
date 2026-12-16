import React, { useCallback, useEffect, useRef, useState } from "react";
import { FileWorkspace } from "../features/files/FileWorkspace";
import { comparisonPair } from "../features/files/fileSelection";
import { ClientDirectory } from "../features/clients/ClientDirectory";
import { ContactForm } from "../features/clients/ContactForm";
import { defaultDirectoryView } from "../features/clients/ClientSearchFields";
import { caseClient } from "../features/clients/cases";
import { StatusPicker } from "../features/clients/CaseStatus";
import { Workspace } from "./Workspace";
import { Sidebar } from "./Sidebar";
import { Tour } from "./Tour";
import { caseOrigin, needsClientRefresh, route, routeHash, routes } from "./routes";
import { Meetings } from "../features/meetings/Meetings";
import { MeetingLog } from "../features/meetings/MeetingLog";
import { api } from "../shared/api";
import { signedOut } from "../shared/session";
import { Icon, Modal } from "../shared/ui";
import { initials, shortDate, today } from "../shared/format";
import "./styles.css";
import "../features/clients/cases.css";

const Overview = React.lazy(() => import("../features/clients/Overview").then(m => ({default:m.Overview})));
const CaseDirectory = React.lazy(() => import("../features/clients/CaseDirectory"));
const Compare = React.lazy(() => import("../features/compare/Compare").then(m => ({default:m.Compare})));

const demo = import.meta.env.MODE === "demo";
const hosted = demo && import.meta.env.VITE_DEMO_RELEASE;
const adviserName = "Emma Brooks";
const defaultPrefs = {
  net: true,
  cash: true,
  surplus: true,
  mix: true,
  type: true,
  date: true,
  source: false,
};
export function App() {
  const [loc, setLoc] = useState(route),
    [guard, setGuard] = useState(false),
    [data, setData] = useState(null),
    [failure, setFailure] = useState(""),
    [reload, setReload] = useState(0);
  const [summary, setSummary] = useState(null);
  const [directoryError, setDirectoryError] = useState("");
  const [directoryRevision, setDirectoryRevision] = useState(0);
  const [editingContact, setEditingContact] = useState(null);
  const [directoryView, setDirectoryView] = useState(defaultDirectoryView);
  const [meetingLogView, setMeetingLogView] = useState({q:"",page:1});
  const [starBusy, setStarBusy] = useState(false);
  const directoryPage = loc.page === "clients";
  const meetingLogPage = loc.page === "meetings" && !loc.clientId;
  const globalPage = directoryPage || loc.page === "workspace" || meetingLogPage;
  const lastDirectoryList = useRef("");
  const caseFlush = useRef(null);
  const caseWrites = useRef(null);
  useEffect(() => {
    if (directoryPage) lastDirectoryList.current = loc.fileId === "favourites" ? "favourites" : "";
  }, [directoryPage, loc.fileId]);
  const refreshDirectory = () => setDirectoryRevision(n => n + 1);
  const [toast, setToast] = useState(""),
    [modal, setModal] = useState(""),
    [mobile, setMobile] = useState(false),
    [edit, setEdit] = useState(null),
    [prefs, setPrefs] = useState(() => {
      try {
        return {
          ...defaultPrefs,
          ...JSON.parse(localStorage.getItem("folio.view")),
        };
      } catch {
        return defaultPrefs;
      }
    });
  const notify = useCallback((msg) => {
    setToast(msg);
  }, []);
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    if (signingOut) return;
    if (guard || (caseFlush.current && !(await caseFlush.current()))) {
      notify("Save or discard your changes before signing out.");
      return;
    }
    setSigningOut(true);
    try {
      await api("/session", "DELETE");
      signedOut();
    } catch {
      notify("Could not sign out. Check your connection and try again.");
      setSigningOut(false);
    }
  }
  async function openGuide(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (guard) {
      event.preventDefault();
      notify("Save or discard your current work first.");
      return;
    }
    if (!caseFlush.current) return;
    event.preventDefault();
    const href = event.currentTarget.href;
    const from = location.href;
    if (!(await caseFlush.current())) {
      notify("Save or discard your case edits before leaving.");
    } else if (location.href === from) {
      location.assign(href);
    }
  }
  const go = (page, id = loc.clientId, fileId, rightId = "", caseId, origin) => {
    if (guard) {
      notify("Save or discard your current work first.");
      return false;
    }
    const targetFile = page === "clients" ? fileId ?? lastDirectoryList.current : fileId;
    if (id && id === loc.clientId && ["file", "meetings", "compare", "decisions"].includes(page)) caseId ??= loc.caseId;
    const from = origin ?? (id === loc.clientId ? caseOrigin(loc, page, caseId, targetFile) : "");
    location.hash = routeHash(page, id, targetFile, rightId, caseId, from);
    setModal("");
    setMobile(false);
    return true;
  };
  useEffect(() => {
    async function change() {
      const target = route();
      if (caseFlush.current) {
        const destination = location.hash;
        const saved = await caseFlush.current();
        if (location.hash !== destination) return;
        if (!saved) {
          history.replaceState(null, "", "#" + routeHash(loc.page, loc.clientId, loc.fileId, loc.rightId, loc.caseId, loc.from));
          notify("Save or discard your case edits before leaving.");
          return;
        }
      }
      if (
        guard &&
        (target.page !== loc.page ||
          target.clientId !== loc.clientId ||
          target.caseId !== loc.caseId ||
          target.fileId !== loc.fileId ||
          target.rightId !== loc.rightId)
      ) {
        history.replaceState(
          null,
          "",
          "#" + routeHash(loc.page, loc.clientId, loc.fileId, loc.rightId, loc.caseId, loc.from),
        );
        notify("Save or discard your current work first.");
        return;
      }
      if (needsClientRefresh(loc, target)) {
        // A meeting or file may have been saved outside this tab. Don't mount
        // the next view with old data while its current snapshot is loading.
        setData(null);
        setReload(n => n + 1);
      }
      setLoc(target);
      setMobile(false);
      setEdit(null);
      const withinFile =
        loc.page === "file" &&
        target.page === "file" &&
        target.clientId === loc.clientId &&
        loc.fileId &&
        target.fileId === loc.fileId;
      if (!withinFile) window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [loc, guard, notify]);
  useEffect(() => {
    let live = true;
    setDirectoryError("");
    api("/directory/summary?current=" + encodeURIComponent(loc.clientId)).then(
      next => { if (live) setSummary(next); },
      e => { if (live) setDirectoryError(e.message); },
    );
    return () => { live = false; };
  }, [loc.clientId, directoryRevision]);
  useEffect(() => {
    let live = true;
    setFailure("");
    setData(null);
    if (globalPage) return;
    api("/clients/" + loc.clientId)
      .then(d => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setFailure(e.message);
      });
    return () => {
      live = false;
    };
  }, [loc.clientId, reload, globalPage]);
  useEffect(() => {
    document.title = routes[loc.page] + " · PlanArc";
  }, [loc.page]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 3600);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    localStorage.setItem("folio.view", JSON.stringify(prefs));
  }, [prefs]);
  const fullClient = !globalPage && data?.client.id === loc.clientId ? data.client : null,
    t = data?.totals;
  const activeCase = fullClient?.cases?.find(item => item.id === loc.caseId);
  const c = caseClient(fullClient, activeCase);
  const originMeeting = activeCase && c.meetings.find(m => loc.from === "meeting:" + m.id);
  const originFile = activeCase && c.plans.find(f => loc.from === "file:" + f.id);
  const forCase = id => id ? "?case_id=" + encodeURIComponent(id) : "";
  const caseQuery = forCase(activeCase?.id);
  const openCase = id => go("overview", loc.clientId, "", "", id);
  const contact = summary?.current?.id === loc.clientId ? summary.current : null;
  const currentName = c?.name || contact?.name;
  const activeFile = c?.plans.find((f) => f.id === loc.fileId);
  const openFile = (id, section = "") => go("file", c.id, id, section);
  const compareFiles = (left, right) => go("compare", c.id, left, right);
  const compareActiveFile = () =>
    compareFiles(...comparisonPair(c.plans, activeFile));
  async function savePlan(plan, destination = activeCase?.id) {
    const updated = await api(
      "/clients/" + c.id + "/files/" + plan.id + forCase(destination),
      "PUT",
      plan,
    );
    setData(updated);
    return updated;
  }
  async function createFile(parameters, caseId = activeCase?.id) {
    const updated = await api(
      "/clients/" + c.id + "/files" + forCase(caseId),
      "POST",
      parameters,
    );
    setData(updated);
    const owner = updated.client.cases.find(c => c.file_ids.includes(parameters.id));
    go("file", c.id, parameters.id, "", owner?.id || "");
    notify(
      parameters.kind === "Plan" ? "Plan created." : "Actual snapshot created.",
    );
  }
  async function save(next) {
    if (activeCase) {
      const edits = new Map(next.meetings.map(m => [m.id, m]));
      next = {...fullClient, meetings: fullClient.meetings.map(m => edits.get(m.id) || m)};
    }
    const updated = await api("/clients/" + c.id, "PUT", next);
    setData(updated);
    return updated;
  }
  async function addMeeting(clientId, note, {stay = false, caseId = activeCase?.id} = {}) {
    const updated = await api("/clients/"+encodeURIComponent(clientId)+"/meetings"+forCase(caseId),"POST",note);
    setData(updated);
    if (!stay) go("meetings",clientId,note.id,"",caseId);
    notify(stay ? "Recording saved." : "Meeting record saved.");
  }
  async function saveCase(id, changes, quiet = false) {
    // A blur can save notes at the same time as a checkbox or case action.
    // Chain only our own writes. Other windows still trigger a revision conflict.
    const previous = caseWrites.current;
    const revision = previous?.clientId === c.id ? previous.revision : c.revision;
    const write = Promise.resolve(revision).then(rev =>
      api("/clients/" + c.id + "/cases" + (id ? "/" + id : ""),
        id ? "PUT" : "POST", {revision:Math.max(c.revision, rev), ...changes}));
    caseWrites.current = {clientId:c.id, revision:write.then(d => d.client.revision, () => c.revision)};
    const updated = await write;
    setData(current => current?.client.id === updated.client.id && current.client.revision <= updated.client.revision
      ? updated : current);
    if (!quiet) notify(id ? "Case updated." : "Case created.");
    if (!id) return updated.client.cases.find(item => !fullClient.cases.some(prev => prev.id === item.id))?.id;
  }
  async function choose(id, rationale, comparedId, comparisonRate, keepCurrent, destination) {
    const updated = await api("/clients/" + c.id + "/selection" + caseQuery, "POST", {
      plan_id: id,
      compared_id: comparedId,
      keep_current: Boolean(keepCurrent),
      destination_case_id: destination,
      comparison_inflation_pct: comparisonRate,
      revision: c.revision,
      rationale,
    });
    setData(updated);
  }
  const addClient = async (info) => {
    if (!summary?.individual_profiles && !(await api("/directory/summary")).individual_profiles)
      throw Error("Restart the PlanArc service to enable individual profiles, then try saving again.");
    const d = await api("/clients", "POST", info);
    refreshDirectory();
    go("overview", d.client.id);
    notify("Client created.");
  };
  async function changeStar(person) {
    if (starBusy) return;
    setStarBusy(true);
    try {
      await api("/directory/"+person.id+"/favourite","PUT",{favourite:!person.favourite});
      refreshDirectory();
    } catch (e) { notify(e.message); }
    finally { setStarBusy(false); }
  }
  function editContact(person, mode = "contact") { setEditingContact(person); setModal(mode); }
  async function saveContact(info) {
    try {
      await api("/directory/"+editingContact.id,"PUT",info);
      if (loc.clientId===editingContact.id && !directoryPage) setReload(n=>n+1);
      setModal("");
      notify("Client details saved.");
    } finally { refreshDirectory(); }
  }
  const caseTabs = [["overview","Overview"],["meetings","Meetings"],["file","Financial files"],
    ["compare","Compare"],["decisions","Decisions"]];
  const editCaseStatus = ["overview","decisions"].includes(loc.page);
  const CaseTitle = editCaseStatus || (loc.page === "file" && !activeFile) ? "h1" : "p";
  const backLink = activeCase && (loc.page === "file" || loc.page === "compare") && (
    originMeeting ? ["Back to meeting", () => go("meetings", c.id, originMeeting.id, "plans")] :
    originFile ? ["Back to " + originFile.name, () => go("file", c.id, originFile.id, "", activeCase.id, "")] :
    loc.from === "client" ? ["Back to client overview", () => go("overview")] :
    loc.from === "overview" ? ["Back to case overview", () => openCase(activeCase.id)] :
    loc.from === "compare" ? ["Back to comparison", () => go("compare")] :
    loc.from === "decisions" ? ["Back to decisions", () => go("decisions")] : null
  );
  const stamp =
    c?.records
      .map((r) => r.as_of)
      .sort()
      .at(-1) || today();
  return (
    <div className="shell">
      {mobile && (
        <button
          className="nav-shade"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <Sidebar client={c} adviserName={adviserName} {...{loc, mobile, summary, directoryError, refreshDirectory, go, setDirectoryView,
        setModal, meetingLogPage, globalPage, openGuide}} />
      <main>
        <header className="topbar">
          <button
            className="mobile-menu icon-btn"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Icon name="menu" />
          </button>
          <div className="crumb">
            {!globalPage && (
              <>
                <button onClick={() => go("clients")}>Clients</button>
                <Icon name="chevron" size={12} />
                {activeCase ?
                  <><button onClick={() => go("overview")}>{currentName}</button>
                    <Icon name="chevron" size={12}/><button onClick={() => go("cases")}>All cases</button>
                    <Icon name="chevron" size={12}/><span>{caseTabs.find(([page])=>page===loc.page)?.[1]}</span></> :
                loc.page === "overview" ? <span>{currentName || "Client overview"}</span> :
                  <><button onClick={() => go("overview")}>{currentName || "Client"}</button>
                    <Icon name="chevron" size={12} /></>}
              </>
            )}
            {!activeCase && loc.page !== "overview" && <span>{loc.page === "meetings" && !meetingLogPage ? "Client meetings" :
              loc.page==="file" && !loc.fileId ? "Financial files" : routes[loc.page]}</span>}
          </div>
          {demo && <div className="preview-label">{import.meta.env.VITE_DEMO_TAG || "v0.1.0"} · Fictional data only</div>}
          <div className="file-date">
            <Icon name="calendar" size={15} />
              {["overview","cases","decisions"].includes(loc.page) ? "Today · " + shortDate(today())
              : "As at " + shortDate((loc.page === "file" && activeFile?.as_of) || stamp)}
            {hosted && <button className="sign-out" onClick={signOut} disabled={signingOut}>
              {signingOut ? "Signing out…" : "Sign out"}
            </button>}
          </div>
        </header>
        <div className="page" key={loc.clientId + ":" + loc.caseId}>
          {demo && activeCase && <Tour loc={loc} go={go} openGuide={openGuide} />}
          {activeCase && <>
            <header className="case-title case-heading">
              <CaseTitle>{activeCase.title}</CaseTitle>
              {editCaseStatus ?
                <StatusPicker status={activeCase.status} change={status =>
                  saveCase(activeCase.id, {details:{title:activeCase.title, status}})}/> :
                <span className="case-status" data-status={activeCase.status}>{activeCase.status}</span>}
            </header>
            <nav className="file-sections case-tabs" aria-label="Case sections">
              {caseTabs.map(([page,label]) =>
                <button key={page} aria-current={page===loc.page?"page":undefined}
                  onClick={()=>go(page,c.id,"","",activeCase.id,"")}>{label}</button>)}
            </nav>
            {backLink && <button className="back-link" onClick={backLink[1]}>
              <Icon name="arrow" size={14}/>{backLink[0]}
            </button>}
          </>}
          {directoryPage ? (
            <ClientDirectory view={directoryView} setView={setDirectoryView} favourites={loc.fileId==="favourites"} setFavourites={yes=>go("clients",loc.clientId,yes?"favourites":"")}
              summary={summary} refreshKey={directoryRevision} onOpen={id=>go("overview",id)} onAdd={()=>setModal("add")}
              onEdit={editContact} onStar={changeStar} busy={starBusy} />
          ) : meetingLogPage ? (
            <MeetingLog view={meetingLogView} setView={setMeetingLogView} {...{go, addMeeting}} />
          ) : loc.page === "workspace" ? (
            <Workspace client={contact} clientCount={summary?.total} go={go} />
          ) : failure ? (
            <div className="panel reading">
              <h2>Unable to open client file</h2>
              <p>{failure}</p>
              <button className="btn" onClick={() => setReload((x) => x + 1)}>
                Try again
              </button>
            </div>
          ) : !c ? (
            <p className="loading">Opening client file…</p>
          ) : loc.caseId && !activeCase ? (
            <section className="panel reading"><h2>Case unavailable</h2>
              <button className="btn" onClick={() => go("overview")}>Client overview</button></section>
          ) : loc.page === "cases" || (loc.page === "file" && !loc.fileId) ? (
            <React.Suspense fallback={<p className="loading">Opening cases…</p>}>
            <CaseDirectory client={fullClient} {...{activeCase,go,saveCase,addMeeting,createFile,openCase,originMeeting}}
              actuals={(data.actual_history || []).filter(row => !activeCase || activeCase.file_ids.includes(row.file_id))}
              positions={data.file_totals || {}}
            />
            </React.Suspense>
          ) : loc.page === "file" && activeFile ? (
            <FileWorkspace
              key={activeFile.id}
              caseQuery={caseQuery}
              guarded={guard}
              destination={loc.rightId}
              navigateSection={(section) => openFile(activeFile.id, section)}
              client={{
                ...c,
                records: activeFile.records,
              }}
              file={activeFile}
              onGuard={setGuard}
              totals={data.file_totals[activeFile.id]}
              positions={data.file_totals}
              {...{ notify, edit, setEdit, savePlan, createFile }}
              updateWorkspace={setData}
              prefs={prefs}
              back={activeCase ? null : () => go("cases")}
              originMeeting={originMeeting}
              openCompare={compareActiveFile}
              openCustom={() => setModal("custom")}
            />
          ) : loc.page === "file" ? (
            <section className="panel reading">
              <h2>File unavailable</h2>
              <button className="btn" onClick={() => go("file")}>
                Back to financial files
              </button>
            </section>
          ) : loc.page === "compare" ? (
            <React.Suspense fallback={<p className="loading">Opening comparison…</p>}>
            <Compare
              key={JSON.stringify([c.id, loc.caseId])}
              client={c}
              caseId={loc.caseId}
              go={go}
              selectedIds={loc.fileId || loc.rightId ? [loc.fileId, loc.rightId] : null}
              selectPair={ids => {
                history.replaceState(null, "", "#" + routeHash("compare", c.id, ids[0], ids[1], loc.caseId, loc.from));
                setLoc(route());
              }}
              {...{ savePlan, notify, choose, openFile }}
              onGuard={setGuard}
            />
            </React.Suspense>
          ) : loc.page === "meetings" ? (
            <Meetings
              key={loc.fileId + ":" + loc.rightId}
              meetingId={loc.fileId}
              initialView={loc.rightId}
              scoped={!!activeCase}
              onGuard={setGuard}
              updateWorkspace={setData}
              approveDraft={({workspace,id})=>{setData(workspace); go("file",c.id,id,"",workspace.client.cases.find(item=>item.file_ids.includes(id))?.id); notify("Reviewed plan created.");}}
              client={c}
              {...{ save, addMeeting, createFile, notify, go }}
              onSample={async (meeting) => {
                const result = await api(
                  "/clients/" +
                    c.id +
                    "/meetings/" +
                    meeting.id +
                    "/sample-plans",
                  "POST",
                );
                setData(result);
                go("compare");
                notify("Sample plans ready to compare.");
              }}
            />
          ) : (
            <React.Suspense fallback={<p className="loading">Opening overview…</p>}>
              <Overview client={c} totals={t} positions={data.file_totals} onGuard={setGuard} {...{go, contact, editContact, changeStar, starBusy, addMeeting, createFile,
                fullClient, activeCase, saveCase, openCase, caseFlush}} decisions={loc.page==="decisions"} />
            </React.Suspense>
          )}
        </div>
      </main>
      {toast && (
        <div className="toast" role="status">
          <Icon name="checkcircle" size={17} />
          {toast}
        </div>
      )}
      {modal === "custom" && (
        <Modal title="Customise financial file" onClose={() => setModal("")}>
          <p className="dialog-lead">
            Choose what appears in your view. Changes apply across client files.
          </p>
          {[
            [
              "Financial summary",
              ["net", "Net worth, assets and liabilities"],
              ["cash", "Cash balances and availability"],
              ["surplus", "Period cash flow and interest"],
              ["mix", "Asset allocation"],
            ],
            [
              "Record details",
              ["type", "Record type"],
              ["date", "As at date"],
              ["source", "Source"],
            ],
          ].map(([head, ...opts]) => (
            <div className="check-list" key={head}>
              <h3>{head}</h3>
              {opts.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={prefs[key]}
                    onChange={(e) =>
                      setPrefs({ ...prefs, [key]: e.target.checked })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          ))}
          <div className="dialog-actions">
            <button className="btn" onClick={() => setPrefs(defaultPrefs)}>
              Restore defaults
            </button>
            <button className="btn primary" onClick={() => setModal("")}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {modal === "add" && <ContactForm groups={summary?.groups || []} save={addClient} close={() => setModal("")} />}
      {(modal === "contact" || modal === "review") && editingContact && <ContactForm person={editingContact} reviewOnly={modal === "review"} groups={summary?.groups || []}
        save={saveContact} close={() => setModal("")} />}
      {modal === "help" && (
        <Modal title="Workspace help" onClose={() => setModal("")}>
          <div className="reading compact-reading">
            <h3>Working in a case</h3>
            <p>
              Open a case to see the next step in Overview. Record the client’s
              objectives in Meetings and their current position in an Actual.
              Create a plan from the Actual or from the meeting’s Plans tab.
            </p>
            <h3>Compare and record a decision</h3>
            <p>
              In Compare, save both files before choosing Record decision or
              Keep current strategy. Open Decisions to review the saved versions,
              add recommendations and complete follow-ups.
            </p>
            <h3>Keyboard</h3>
            <p>
              Tab moves between controls, Enter activates a button and Escape
              closes a dialog.
            </p>
          </div>
        </Modal>
      )}
      {modal === "profile" && (
        <Modal title="Adviser workspace" onClose={() => setModal("")}>
          <div className="profile-info">
            <span className="avatar adviser-avatar">{initials(adviserName)}</span>
            <div>
              <h3>{adviserName}</h3>
              <p>Financial adviser · {hosted ? "Shared demo" : "Local prototype"}</p>
            </div>
          </div>
          <p className="dialog-lead">
            {hosted ? "Use fictional data only. Everyone shares the same records. Each new release starts with fresh examples." :
              demo ? "Fictional data only. The preview database resets when the server restarts." :
              "Individual client files are stored on this computer. The initial Alex Chen file contains fictional sample data."}
          </p>
        </Modal>
      )}
    </div>
  );
}
