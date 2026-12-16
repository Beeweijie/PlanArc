import React, { useRef, useState } from "react";
import { FavouriteButton } from "./ClientDirectory";
import { DecisionSummary, DecisionReview } from "./DecisionSummary";
import { caseItems, overviewActivity } from "./cases";
import { sortedFiles } from "../files/fileSelection";
import { NewFile } from "../files/FileLibrary";
import { MeetingEditor } from "../meetings/MeetingEditor";
import { CaseDialog } from "./AdviceCases";
import { CaseOverview } from "./CaseOverview";
import { financialPosition, positionAmount } from "../files/financialPosition";
import { Icon, Modal } from "../../shared/ui";
import { ageOn, money, shortDate, today } from "../../shared/format";
import "./overview.css";

function addressText(address) {
  if (!address) return "";
  return [address.unit, address.street, address.suburb, address.state, address.postcode, address.country]
    .filter(Boolean).join(", ");
}

function ProfileFacts({ client, contact }) {
  const facts = [
    ["Title", client.title], ["First name", client.first_name], ["Last name", client.last_name], ["Preferred name", client.preferred_name],
    ["Client status", client.client_status], ["Next review", client.next_review_date && shortDate(client.next_review_date)],
    ["Date of birth", client.date_of_birth && shortDate(client.date_of_birth)],
    ["Mobile number", client.phone], ["Email address", client.email],
    ["Preferred contact", [client.preferred_contact_method, client.preferred_contact_time].filter(Boolean).join(" · ")],
    ["Groups", contact?.groups.join(", ")],
    ["Gender", client.gender], ["Relationship status", client.relationship_status], ["Dependants", client.dependants],
    ["Nationality", client.nationality], ["Country of residence", client.country_of_residence],
    ["Preferred language", client.preferred_language], ["Alternative phone", client.alternative_phone],
    ["Preferred meeting method", client.preferred_meeting_method],
    ["Residential address", addressText(client.residential_address)], ["Postal address", addressText(client.postal_address)],
    ["Employment status", client.employment_status], ["Occupation", client.occupation], ["Employer", client.employer],
    ["Expected retirement age", client.expected_retirement_age], ["Assigned adviser", client.assigned_adviser],
    ["Client since", client.client_since && shortDate(client.client_since)], ["Referral source", client.referral_source],
    ["Internal notes", client.internal_notes],
  ].filter(([,value]) => value || value === 0);
  return <dl className="contact-values">{facts.map(([label, value]) =>
    <div key={label} className={label === "Internal notes" ? "profile-notes" : ""}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>;
}

const filters = {open:"Open cases", awaiting:"Awaiting decision"};

function ClientSummary({client, contact, editContact, changeStar, starBusy, actual, showProfile}) {
  const fileAge = ageOn(actual?.planning.retirement.date_of_birth, actual?.as_of);
  const age = client.date_of_birth ? "Age " + ageOn(client.date_of_birth)
    : fileAge != null && "Age " + fileAge + " on " + shortDate(actual.as_of);
  const preferred = [client.preferred_contact_method, client.preferred_contact_time].filter(Boolean).join(" · ");
  const phone = client.phone || client.alternative_phone;
  return <header className="overview-heading">
    <div className="overview-name">
      <h1>{[client.title, client.name].filter(Boolean).join(" ")}</h1>
      {client.client_status && <span className="client-state" data-state={client.client_status}>{client.client_status}</span>}
      {contact && <FavouriteButton person={contact} change={changeStar} busy={starBusy}/>}
    </div>
    <div className="actions">
      <button className="btn" onClick={showProfile}><Icon name="user" size={16}/>View profile</button>
      <button className="btn" disabled={!contact} onClick={() => editContact(contact)}>Edit details</button>
    </div>
    <div className="overview-contact">
      {client.preferred_name && <span>Goes by <b>{client.preferred_name}</b></span>}
      {age && <span>{age}</span>}
      {phone && <a href={"tel:" + phone.replace(/[^+0-9]/g, "")}>{phone}</a>}
      {client.email && <a href={"mailto:" + encodeURIComponent(client.email).replace("%40","@")}>{client.email}</a>}
      {preferred && <span>Prefers <b>{preferred}</b></span>}
      {client.assigned_adviser && <span>Adviser <b>{client.assigned_adviser}</b></span>}
    </div>
  </header>;
}

function Activity({client, activity, openMeeting, review, filter, selectFilter, setEditor}) {
  const next = client.next_review_date;
  const overdue = next && next < today();
  return <>
    <div className="overview-activity" role="group" aria-label="Client activity">
      <button onClick={() => activity.last ? openMeeting(activity.last) : setEditor("meeting")}>
        <span>Last meeting</span><b>{activity.last ? shortDate(activity.last.day) : "Add meeting"}</b>
        <Icon name="chevron" size={15}/>
      </button>
      <button disabled={!review} onClick={review} className={overdue ? "past-review" : ""}>
        <span>Next review{overdue && " · Overdue"}</span><b>{next ? shortDate(next) : "Set date"}</b>
        <Icon name="calendar" size={16}/>
      </button>
      {Object.entries(filters).map(([key,label]) =>
        <button key={key} aria-pressed={filter === key} onClick={() => selectFilter(key)}>
          <span>{label}</span><b>{activity[key].length}</b><Icon name="chevron" size={15}/>
        </button>)}
    </div>
    <div className="overview-tools" role="group" aria-label="Quick actions">
      {[["create","plus","New case"],["meeting","meeting","New meeting"],["actual","wallet","New actual"],
        ["plan","growth","New plan"],["recording","mic","Add recording"]].map(([mode,icon,label]) =>
        <button key={mode} className="btn" onClick={() => setEditor(mode)}><Icon name={icon} size={17}/>{label}</button>)}
    </div>
  </>;
}

function FollowUps({meetings, cases, owner, openMeeting, openDecisions}) {
  const steps = cases.flatMap(c => (c.next_steps || []).filter(s => !s.done).map(step => ({step, c})));
  const count = meetings.length + steps.length;
  if (!count) return null;
  return <section className="panel overview-follow" aria-label="Follow-ups">
    <h2>Follow-ups <small>{count}</small></h2>
    <div className="follow-list">
      {steps.map(({step, c}, index) => <div className="follow-row" key={"step:" + index}>
        <button onClick={() => openDecisions(c.id)}>
          <Icon name="notes" size={17}/><span><b>{step.text}</b><small>{c.title}</small></span>
          <Icon name="chevron" size={15}/>
        </button>
      </div>)}
      {meetings.map(m => {
        const linked = owner(m);
        return <div className="follow-row" key={m.id}>
          <button title={m.follow_up} onClick={() => openMeeting(m)}>
            <Icon name="notes" size={17}/>
            <span><b>{m.follow_up}</b><small>{m.title} · {shortDate(m.day)}</small></span>
            <Icon name="chevron" size={15}/>
          </button>
          {linked && <button className="link" onClick={() => openDecisions(linked.id)}>
            <span>{linked.title}</span><Icon name="arrow" size={15}/>
          </button>}
        </div>;
      })}
    </div>
  </section>;
}

function FinancialSummary({actuals, positions, open, create, inCase = false, actual = actuals[0], setSelected}) {
  const totals = positions[actual?.id];
  const heading = inCase ? "Current position" : "Financial position";
  const describe = file => [file.name, shortDate(file.as_of), "v" + file.version].join(" · ");
  if (!actual) return <section className="panel overview-finance">
    <div className="panel-head"><h2>{heading}</h2>
      <button className="link" onClick={create}>Add first Actual <Icon name="plus" size={15}/></button>
    </div>
  </section>;
  const pos = financialPosition(actual.records, totals, actual.confirmed_empty_groups);
  const available = pos.cash == null ? pos.cash : totals?.available_cash == null ? null : Number(totals.available_cash);
  const measures = [
    ["Net worth", pos.worth], ["Available cash", available],
    [pos.surplus < 0 ? "Monthly deficit" : "Monthly surplus", pos.surplus < 0 ? -pos.surplus : pos.surplus],
    ["Superannuation", pos.groups.find(g => g.key === "Super").value],
  ];
  return <section className="panel overview-finance">
    <div className="panel-head"><h2>{heading}</h2>
      {inCase && (actuals.length > 1 ?
        <select className="actual-switch" aria-label="Current Actual" value={actual.id}
          onChange={e => setSelected(e.target.value)}>
          {actuals.map(file => <option value={file.id} key={file.id}>{describe(file)}</option>)}
        </select> : <span className="actual-caption">{describe(actual)}</span>)}
      <button className="link" onClick={() => open(actual)}>
        <span>{inCase ? "Open Actual" : "Latest Actual · " + shortDate(actual.as_of) + " · v" + actual.version}</span><Icon name="arrow" size={15}/>
      </button>
    </div>
    <dl>{measures.map(([label, amount]) =>
      <div key={label}><dt>{label}</dt><dd>{positionAmount(amount)}</dd></div>)}</dl>
  </section>;
}

function ClientHighlights({activity, items, filter, panelRef, openCase, openItem, go, setEditor}) {
  const open = activity[filter || "open"];
  const recent = items.filter(i => i.date && i.date <= today()).slice(0, 4);
  return <div className="overview-highlights">
    <section className="panel" ref={panelRef} tabIndex={-1} aria-label="Case highlights">
      <div className="panel-head">
        <h2>{filters[filter || "open"]} <span className="count">{open.length > 3 ? "3 of " : ""}{open.length}</span></h2>
        <button className="link" onClick={() => go("cases")}>View all cases <Icon name="arrow" size={15}/></button>
      </div>
      {open.slice(0,3).map(c => <button key={c.id} className="highlight-row" onClick={() => openCase(c.id)}>
        <span><b>{c.title}</b>{c.objective && <small>{c.objective}</small>}</span>
        <span className="case-status" data-status={c.status}>{c.status}</span>
        <Icon name="chevron" size={15}/>
      </button>)}
      {!open.length && <p className="case-empty">{filter === "awaiting" ? "No cases awaiting a decision." : "No open cases."}</p>}
    </section>
    <section className="panel">
      <div className="panel-head"><h2>Recent activity</h2>
        {!!activity.unassignedDecisions.length &&
          <button className="link" onClick={() => setEditor("decisions")}>Unassigned decisions ({activity.unassignedDecisions.length})</button>}
      </div>
      {recent.map(item => <button className="highlight-row" key={item.key} onClick={() => openItem(item)}>
        <span><b>{item.title}</b><small>{[item.type, item.version && "v" + item.version,
          item.owners.length > 1 ? "Shared" : item.owners[0]?.title].filter(Boolean).join(" · ")}</small></span>
        <time dateTime={item.date}>{shortDate(item.date)}</time><Icon name="chevron" size={15}/>
      </button>)}
      {!recent.length && <p className="case-empty">No meetings or financial files to show yet.</p>}
    </section>
  </div>;
}

function DecisionList({choices, select}) {
  return [...choices].reverse().map((c, i) => (
    <button className="list-line full-button" key={i} onClick={() => select(c)}>
      <Icon name="checkcircle" /><span className="decision-label"><b>{c.name}</b>
        {c.rationale && <span>{c.rationale}</span>}</span><small>{shortDate(c.date)} · v{c.plan.version}</small>
    </button>
  ));
}

export function Overview({ client, totals, go, contact, editContact, changeStar, starBusy, addMeeting, createFile,
  fullClient, activeCase, saveCase, openCase, positions, caseFlush, decisions, onGuard }) {
  const [detail, setDetail] = useState(null);
  const [editor, setEditor] = useState("");
  const choice = client.choices.at(-1);
  const files = sortedFiles(client.plans);
  const actuals = files.filter(f => f.kind === "Actual");
  const [selected, setSelected] = useState("");
  const actual = actuals.find(f => f.id === selected) || actuals[0];
  const positionTotals = activeCase ? positions[actual?.id] : totals;
  const activity = overviewActivity(client, today());
  const items = caseItems(fullClient);
  const openItem = item => go(item.note ? "meetings" : "file", client.id, item.id, "",
    item.owners.length === 1 ? item.owners[0].id : "");
  const [filter, setFilter] = useState("");
  const panelRef = useRef(null);
  const closeEditor = () => setEditor("");
  const owner = m => fullClient.cases.find(c => c.meeting_ids.includes(m.id));
  const openMeeting = m => go("meetings", client.id, m.id, "", owner(m)?.id);
  function selectFilter(key) {
    setFilter(filter === key ? "" : key);
    panelRef.current.focus({preventScroll:true});
    panelRef.current.scrollIntoView({block:"nearest"});
  }
  const cases = activeCase ? undefined : fullClient.cases;
  const unassigned = activity.unassignedDecisions;
  return (
    <>
      {!activeCase && <>
        <ClientSummary {...{client, contact, editContact, changeStar, starBusy, actual}}
          showProfile={() => setEditor("profile")}/>
        <Activity {...{client, activity, openMeeting, filter, selectFilter, setEditor}}
          review={contact && (() => editContact(contact, "review"))}/>
        <FollowUps meetings={activity.followUps} cases={cases} {...{owner, openMeeting}}
          openDecisions={id => go("decisions",client.id,"","",id)}/>
        <FinancialSummary {...{actuals, positions}}
          create={() => setEditor("actual")} open={() => openItem(items.find(i => !i.note && i.id === actual.id))}/>
        <ClientHighlights {...{activity, items, filter, panelRef, openCase, openItem, go, setEditor}}/>
      </>}
      {activeCase && <CaseOverview key={activeCase.id} active={activeCase}
        {...{client, go, saveCase, caseFlush, decisions, actual, openMeeting, onGuard}} show={setEditor} lastMeeting={activity.last}>
        {!decisions && actual && <FinancialSummary inCase {...{actuals, positions, actual, setSelected}}
          open={file => go("file", client.id, file.id)}/>}
      </CaseOverview>}
      {["create","edit","add","recording"].includes(editor) && <CaseDialog dialog={{mode:editor}}
        active={activeCase} cases={fullClient.cases} clientId={client.id} close={closeEditor}
        {...{items, addMeeting, saveCase, openCase}}/>}
      {activeCase && decisions && <section className={"panel overview-decisions" + (choice ? "" : " no-decisions")}>
        <div className="panel-head"><h2>Decision history</h2>
          {choice && <button className="link" onClick={() => setDetail(choice)}>View saved selection <Icon name="arrow" size={15}/></button>}
        </div>
        {choice ? <DecisionList choices={client.choices} select={setDetail}/> :
          <p className="case-empty">No decision recorded yet.</p>}
      </section>}
      {editor === "decisions" && <Modal title="Unassigned decisions" wide onClose={closeEditor}>
        <DecisionList choices={unassigned} select={c => {closeEditor(); setDetail(c);}}/>
      </Modal>}
      {editor === "profile" && <Modal title={client.name} className="overview-profile" wide onClose={closeEditor}>
        <ProfileFacts client={client} contact={contact}/>
        <div className="dialog-actions">
          <button className="btn" onClick={closeEditor}>Close</button>
          <button className="btn primary" disabled={!contact} onClick={() => {closeEditor(); editContact(contact);}}>Edit details</button>
        </div>
      </Modal>}
      {editor === "meeting" && <MeetingEditor client={client} cases={cases} save={addMeeting} close={closeEditor}/>}
      {editor === "actual" && <NewFile cases={cases} files={files} kind="Actual" create={createFile} close={closeEditor}/>}
      {editor === "plan" && <NewFile cases={cases} files={files} kind="Plan" initialSource={actual}
        create={createFile} close={closeEditor}/>}
      {detail && (
        <Modal title={detail.name} wide onClose={() => setDetail(null)}>
          <DecisionSummary choice={detail} client={client}/>
          <DecisionReview choice={detail} client={client} actual={actual} totals={positionTotals}/>
          <details className="method"><summary>Saved calculation details</summary>
          <p className="dialog-lead">
            Selected {shortDate(detail.date)} · Saved version{" "}
            {detail.plan.version}
          </p>
          {[
            ["Monthly extra repayment", detail.plan.mortgage],
            ["Monthly investment", detail.plan.invest],
            [
              "Investment contributions over " + detail.plan.years + " year(s)",
              detail.result.invested,
            ],
          ].map(([k, v]) => (
            <div className="detail-row" key={k}>
              <span>{k}</span>
              <b>{money(v)}</b>
            </div>
          ))}
          <div className="detail-row">
            <span>Estimated interest saved</span>
            <b>
              {detail.result.interest_saved == null
                ? "Pending at selection"
                : money(detail.result.interest_saved)}
            </b>
          </div>
          {detail.rationale && <p className="preserve">{detail.rationale}</p>}
          {detail.result.planning && (
            <details className="method">
              <summary>Forecast, tax and retirement at selection</summary>
              {[
                ["Projected net worth", detail.result.ending_position?.worth],
                [
                  "Personal tax · " +
                    (detail.result.planning.tax?.financial_year ||
                      "FY pending"),
                  detail.result.planning.tax?.personal_tax,
                ],
                [
                  "First-year retirement spending",
                  detail.result.planning.retirement?.target_nominal,
                ],
                [
                  "Retirement funding needed · today’s AUD",
                  detail.result.planning.retirement?.target_capital,
                ],
              ].map(([name, value]) => (
                <div className="detail-row" key={name}>
                  <span>{name}</span>
                  <b>{value == null ? "Pending at selection" : money(value)}</b>
                </div>
              ))}
            </details>
          )}
          </details>
        </Modal>
      )}
    </>
  );
}
