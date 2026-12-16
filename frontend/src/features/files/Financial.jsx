import React, { useState } from "react";
import { FinancialRecords } from "./FinancialRecords";
import { inRecordView, moduleFor, modulesInFile, recordDestination, recordView, setModuleCoverage } from "./fileModules";
import { NewFile } from "./FileLibrary";
import { sortedFiles } from "./fileSelection";
import { Field, Icon, Modal } from "../../shared/ui";
import { ageOn, shortDate } from "../../shared/format";
import { ActualMenu } from "./ActualMenu";
import { RecordEditor } from "./RecordEditor";
import { useAssetInheritance } from "./useAssetInheritance";

export function Financial({
  client,
  file,
  guarded,
  showHistory,
  caseQuery,
  back,
  originMeeting,
  savePlan,
  updateWorkspace,
  createFile,
  totals,
  notify,
  openCompare,
  openCustom,
  prefs,
  edit,
  setEdit,
  sectionNav,
  destination,
  navigateSection,
  children,
}) {
  const isPlan = file.kind === "Plan";
  const assetSources = useAssetInheritance(client, file, caseQuery);
  const fileAge = ageOn(file.planning.retirement.date_of_birth, file.as_of);
  const [settings, setSettings] = useState(false);
  const [startingPlan, setStartingPlan] = useState(false);
  const actualOverview = !isPlan && (!destination || destination==="overview");
  const modules = modulesInFile(file);
  const view = recordView(file, modules, destination);
  return (
    <>
      {back && <button className="back-link" onClick={back}>
        <Icon name="arrow" size={14} />
        All cases
      </button>}
      <div className={"page-heading financial-detail-heading"+(actualOverview?" actual-heading":"")}>
        <div>
          <h1>{file.name}</h1>
          <p>
            {client.name} · {file.kind} · {shortDate(file.as_of)} ·{" "}
            {actualOverview ? "v"+file.version :
              <button type="button" className="link" title="Version history" onClick={showHistory}>Version {file.version}</button>}
            {!actualOverview && fileAge != null && <span style={{whiteSpace:"nowrap"}}> · Age at file date {fileAge}</span>}
          </p>
        </div>
        <div className="actions">
          {actualOverview ? <>
            <button className="btn" disabled={guarded} onClick={()=>setSettings(true)}>
              <Icon name="edit" size={15}/> Edit
            </button>
            <button className="btn primary" disabled={guarded} onClick={()=>setStartingPlan(true)}>
              <Icon name="plus" size={15}/> Create plan
            </button>
            <ActualMenu label="More options" actions={[["Version history",showHistory],["Customise",openCustom]]}/>
          </> : <>
            <button className="btn" disabled={guarded} onClick={() => setStartingPlan(true)}>
              <Icon name="copy" size={15} />
              {isPlan ? "Create variation" : "Start plan from actual"}
            </button>
            <button className="btn" disabled={guarded} onClick={() => setSettings(true)}>
              <Icon name="edit" size={15} />
              {isPlan ? "Edit plan details" : "Edit snapshot details"}
            </button>
            <button className="btn" onClick={openCustom}>
              <Icon name="sliders" size={16} />
              Customise
            </button>
          </>}
        </div>
      </div>
      {startingPlan && (
        <NewFile
          files={isPlan ? [file] : sortedFiles(client.plans)}
          cases={caseQuery ? undefined : client.cases}
          fixedSource={isPlan}
          meeting={!isPlan ? originMeeting : undefined}
          initialSource={file}
          kind="Plan"
          create={createFile}
          close={() => setStartingPlan(false)}
        />
      )}
      {sectionNav}
      {children || (
        <FinancialRecords
          assetSources={assetSources}
          clientId={client.id}
          updateWorkspace={updateWorkspace}
          file={file}
          totals={totals}
          prefs={prefs}
          modules={modules}
          view={view}
          navigate={navigateSection}
          edit={setEdit}
          linkHolding={(holdingId, accountId) => {
            if (assetSources.has(holdingId)) {
              setEdit({ id: holdingId, linkTo: accountId });
              return;
            }
            return savePlan({
              ...file,
              records: file.records.map((r) =>
                r.id === holdingId
                  ? {
                      ...r,
                      details: {
                        ...r.details,
                        investment_account_id: accountId,
                      },
                    }
                  : r,
              ),
            });
          }}
          markEmpty={async (module, confirmed) => {
            await savePlan({
              ...file,
              confirmed_empty_groups: setModuleCoverage(
                file,
                module,
                confirmed,
              ),
            });
          }}
          compare={client.plans.length > 1 ? openCompare : null}
        />
      )}
      {edit && (
        <RecordEditor
          inheritance={assetSources.get(edit.id)}
          key={edit.id || "new"}
          linkTo={edit.linkTo}
          record={edit.linkTo ? file.records.find(r => r.id === edit.id) :
            edit.create ? { as_of: file.as_of, ...edit } : edit}
          client={client}
          fileKind={file.kind}
          fileEditor
          onClose={() => setEdit(null)}
          save={async (record) => {
            const records = edit.create
              ? [...client.records, record]
              : client.records.map((r) => (r.id === record.id ? record : r));
            const module = moduleFor(record);
            await savePlan({
              ...file,
              records,
              confirmed_empty_groups: setModuleCoverage(
                file,
                module,
                false,
                records,
              ),
            });
            setEdit(null);
            if (
              destination && destination !== "overview" && !inRecordView(record, view) &&
              !(
                view.active.id === "investment-accounts" &&
                record.details?.investment_account_id
              )
            )
              navigateSection(recordDestination(module.id, view.subtype && module.id === view.active.id ? record.subtype : ""));
            notify("Financial record saved.");
          }}
        />
      )}
      {settings && (
        <FileSettings
          file={file}
          save={savePlan}
          close={() => setSettings(false)}
          notify={notify}
        />
      )}
    </>
  );
}

function FileSettings({ file, save, close, notify }) {
  const [draft, setDraft] = useState({ ...file });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const update = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }));
  async function submit(e) {
    e.preventDefault();
    if (busy || !draft.name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await save({ ...draft, name: draft.name.trim() });
      notify("File details saved.");
      close();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        file.kind === "Plan" ? "Edit plan details" : "Edit snapshot details"
      }
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field
            label={file.kind === "Plan" ? "Plan name" : "Snapshot name"}
            span
          >
            <input
              required
              maxLength={90}
              value={draft.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </Field>
          <Field
            label={file.kind === "Plan" ? "Plan start date" : "As at date"}
          >
            <input
              type="date"
              required
              value={draft.as_of}
              onChange={(e) => update("as_of", e.target.value)}
            />
          </Field>
          {file.kind === "Plan" && (
            <>
              <Field label="Projection period (years)">
                <input
                  type="number"
                  min="1"
                  max="30"
                  step="1"
                  required
                  value={draft.years}
                  onChange={(e) => update("years", e.target.value)}
                />
              </Field>
              <Field label="Extra mortgage / month (AUD)">
                <input
                  type="number"
                  min="0"
                  step=".01"
                  required
                  value={draft.mortgage}
                  onChange={(e) => update("mortgage", e.target.value)}
                />
              </Field>
              <Field label="Investment / month (AUD)">
                <input
                  type="number"
                  min="0"
                  step=".01"
                  required
                  value={draft.invest}
                  onChange={(e) => update("invest", e.target.value)}
                />
              </Field>
              <Field label="Linked loan">
                <select
                  value={draft.loan_id || ""}
                  onChange={(e) => update("loan_id", e.target.value || null)}
                >
                  <option value="">Default loan</option>
                  {file.records
                    .filter((r) => r.kind === "Loan")
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Annual net investment return (%)">
                <input
                  type="number"
                  min="-99.99"
                  max="100"
                  step=".01"
                  value={draft.return_rate ?? ""}
                  onChange={(e) =>
                    update(
                      "return_rate",
                      e.target.value === "" ? null : e.target.value,
                    )
                  }
                />
              </Field>
            </>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy}>
            Save file details
          </button>
        </div>
      </form>
    </Modal>
  );
}
