import React, {useState} from "react";
import {Icon} from "../../shared/ui";
import {shortDate} from "../../shared/format";
import {CompareDialog} from "../files/FileLibrary";
import {comparisonPair, previousPair} from "../files/fileSelection";
import {caseComparison} from "./caseComparisonRows";

export function CaseComparison({client, go, caseId}) {
  const [choosing, setChoosing] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);
  const {plans, rows} = caseComparison(client.plans);
  if (!plans.length) return null;
  const differences = rows.filter(row => row.different);
  const filtered = onlyChanges && differences.length > 0;
  const compare = (left, right) => go("compare", client.id, left, right);
  function openComparison() {
    if (plans.length > 2) setChoosing(true);
    else if (plans.length === 2) compare(plans[0].id, plans[1].id);
    else compare(...comparisonPair(client.plans, plans[0]));
  }
  return <section className="panel case-comparison" aria-label="Plan comparison">
    <div className="panel-head">
      <h2>{plans.length === 1 ? "Plan summary" : "Plan comparison"}</h2>
      <div className="actions">
        {differences.length > 0 && <label className="case-differences">
          <input type="checkbox" checked={filtered} onChange={e => setOnlyChanges(e.target.checked)}/>
          Differences only ({differences.length})
        </label>}
        {client.plans.length > 1 && <button className="link" onClick={openComparison}>
          {plans.length === 1 ? "Compare with Actual" : "Compare plans"} <Icon name="arrow" size={15}/>
        </button>}
      </div>
    </div>
    <div className="case-matrix">
      <table aria-label="Saved plan inputs" style={{minWidth:200 + 164 * plans.length}}>
        <thead><tr><th scope="col">Saved inputs</th>
          {plans.map(plan => <th scope="col" key={plan.id}>
            <button className="link" onClick={() => go("file",client.id,plan.id)}>{plan.name}</button>
            <small>{shortDate(plan.as_of)} · v{plan.version}</small>
          </th>)}
        </tr></thead>
        <tbody>{(filtered ? differences : rows).map(({label, hint, values, different}) =>
          <tr key={JSON.stringify([label,hint])} className={different ? "different" : undefined}>
            <th scope="row">{label}{hint && <small>{hint}</small>}</th>
            {values.map((value, index) => <td key={plans[index].id}>{value}</td>)}
          </tr>)}</tbody>
      </table>
    </div>
    {new Set(plans.map(p => p.as_of)).size > 1 &&
      <p className="case-price-note">Amounts use each plan’s own date. Open Compare for a common price basis.</p>}
    {choosing && <CompareDialog files={plans} initialPair={previousPair(client.id, caseId, plans)}
      close={() => setChoosing(false)} compare={compare}/>}
  </section>;
}
