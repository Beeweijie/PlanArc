import { positionMeasures } from "./financialPosition";
import React, { useEffect, useRef, useState } from "react";
import { CashFlowReport } from "./FinancialReports";
import { Financial } from "./Financial";
import { VersionHistory } from "./VersionReview";
import { PlanOverview } from "../planning/PlanOverview";
import { Movements } from "../planning/Movements";
import { PlanningPanel } from "../planning/PlanningPanel";
import { api } from "../../shared/api";
import { money, shortDate } from "../../shared/format";
import "./workspace-analysis.css";

const ActualOverview = React.lazy(() => import("./ActualOverview").then(m=>({default:m.ActualOverview})));

const aud = (v) => (v == null ? "Pending" : money(v));

function ForecastReport({ file, report }) {
  const [month, setMonth] = useState("");
  const points = report.points || [];
  const inspected = points.find((p) => p.date === month) || points.at(-1);
  if (!inspected)
    return (
      <p className="panel reading">
        Enter a plan date and opening balances to calculate this forecast.
      </p>
    );
  const previous = points[points.indexOf(inspected) - 1];
  const entries = report.events.filter(
    (e) => previous && e.date > previous.date && e.date <= inspected.date,
  );
  const names = Object.fromEntries(file.records.map((r) => [r.id, r.name]));
  return (
    <section className="panel period-report">
      <div className="panel-head">
        <div>
          <h2>Balance forecast</h2>
          <p className="subline">Client share in nominal AUD</p>
        </div>
        <label className="field">
          <span>Period ending</span>
          <select
            value={inspected.date}
            onChange={(e) => setMonth(e.target.value)}
          >
            {points.map((p) => (
              <option key={p.date} value={p.date}>
                {shortDate(p.date)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Balance</th>
              <th className="money-cell">Opening · {shortDate(file.as_of)}</th>
              <th className="money-cell">
                Forecast · {shortDate(inspected.date)}
              </th>
            </tr>
          </thead>
          <tbody>
            {positionMeasures.map(([name, key]) => (
              <tr key={key}>
                <td>{name}</td>
                <td className="money-cell">{aud(points[0][key])}</td>
                <td className="money-cell">{aud(inspected[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {report.missing?.length > 0 && (
        <section className="forecast-notes">
          <h3>Assumptions to review ({report.missing.length})</h3>
          <ul>
            {report.missing.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="forecast-notes">
        <h3>Payments and transfers this period ({entries.length})</h3>
        {entries.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Entry</th>
                  <th>From</th>
                  <th>To</th>
                  <th className="money-cell">Amount</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={e.id + "-" + i}>
                    <td>{shortDate(e.date)}</td>
                    <td>{e.kind}</td>
                    <td>{names[e.source_id] || e.source_id || "External"}</td>
                    <td>{names[e.target_id] || e.target_id || "External"}</td>
                    <td className="money-cell">{aud(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No payments recorded for this period.</p>
        )}
      </section>
    </section>
  );
}

export function FileWorkspace(props) {
  const [history,setHistory] = useState(false);
  const showHistory = () => setHistory(true);
  const { file, client, savePlan, notify, destination, navigateSection } =
    props;
  const reports = [
    "movements",
    "planning",
    "retirement",
    ...(file.kind === "Plan" ? ["forecast"] : []),
  ];
  const section = !destination || destination === "overview" ? "overview" :
    reports.includes(destination) ? destination : "records";
  const lastModule = useRef("records");
  useEffect(() => {
    if (section === "records") lastModule.current = destination;
  }, [section, destination]);
  const [load, setLoad] = useState(null),
    [retry, setRetry] = useState(0);
  const url =
    section === "planning" || section === "retirement"
      ? "analysis"
      : section === "forecast"
        ? "projection"
        : "";
  const version = file.version;
  useEffect(() => {
    let active = true;
    if (url)
      api(
        "/clients/" +
          encodeURIComponent(client.id) +
          "/files/" +
          encodeURIComponent(file.id) +
          "/" +
          url,
      ).then(
        (data) => {
          if (active) setLoad({ url, version, data });
        },
        (error) => {
          if (active) setLoad({ url, version, error: error.message });
        },
      );
    return () => {
      active = false;
    };
  }, [url, version, client.id, file.id, retry]);
  const tabs = [
    ["overview", file.kind === "Plan" ? "Plan overview" : "Actual overview"],
    ["records", "Financial records"],
    ["movements", "Cash movements"],
    ["planning", "Tax & retirement"],
  ];
  if (file.kind === "Plan") tabs.push(["forecast", "Forecast"]);
  const nav = (
    <nav className="file-sections" aria-label="Sections in this financial file">
      {tabs.map(([key, label]) => (
        <button
          type="button"
          key={key}
          aria-current={section === key || (section === "retirement" && key === "planning") ? "page" : undefined}
          onClick={() => navigateSection(key === "records" ? lastModule.current : key)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
  let content = null;
  if (section === "overview")
    content = file.kind === "Plan" ? <PlanOverview {...props}/> :
      <React.Suspense fallback={<p className="loading">Opening Actual overview…</p>}>
        <ActualOverview {...props} showHistory={showHistory}/>
      </React.Suspense>;
  if (section === "movements")
    content = (
      <Movements
        file={file}
        clientId={client.id}
        save={async (next) => {
          await savePlan(next);
          notify("Movement saved to this file.");
        }}
      />
    );
  if (url) {
    const current = load?.url === url && load.version === version ? load : null;
    content = !current ? (
      <p className="panel reading" role="status">
        Calculating…
      </p>
    ) : current.error ? (
      <div className="panel reading" role="alert">
        {current.error}{" "}
        <button
          className="link"
          onClick={() => {
            setLoad(null);
            setRetry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </div>
    ) : url === "analysis" ? (
      <PlanningPanel key={section} initialArea={section === "retirement" ? "retirement" : "tax"} {...{ file, savePlan, notify }} report={current.data} />
    ) : (
      <ForecastReport file={file} report={current.data} />
    );
  }
  if (section === "forecast" && props.prefs.surplus) {
    content = (
      <div className="forecast-reports">
        <CashFlowReport file={file} clientId={client.id} navigate={navigateSection} edit={props.setEdit} />
        {content}
      </div>
    );
  }
  return (
    <>
      <Financial {...props} sectionNav={nav} showHistory={showHistory}>
        {content}
      </Financial>
      {history && <VersionHistory {...{client,file}} caseQuery={props.caseQuery} close={()=>setHistory(false)}/>}
    </>
  );
}
