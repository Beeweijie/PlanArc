import React, { useRef, useState } from "react";
import { Field, Modal } from "../../shared/ui";
import { ageOn, shortDate, today } from "../../shared/format";
import { usePagedResults } from "../../shared/usePagedResults";
import { sortedFiles } from "../files/fileSelection";
import "./contact-form.css";

const countries = ["Australia", "New Zealand", "United Kingdom", "China", "India", "Singapore", "United States"];
const languages = ["English", "Mandarin", "Cantonese", "Hindi", "Arabic", "Vietnamese", "Spanish"];
const states = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];

function Suggestions({ id, values }) {
  return <datalist id={id}>{values.map(v => <option key={v} value={v} />)}</datalist>;
}

function Choice({ label, value, change, options, custom, limit }) {
  const [other, setOther] = useState(Boolean(custom && value && !options.includes(value)));
  return <div className="profile-choice">
    <Field label={label}>
      <select value={other ? custom : value || ""} onChange={e => {
        const choice = e.target.value;
        setOther(choice === custom);
        change(choice === custom ? "" : choice);
      }}>
        <option value="">Select</option>
        {options.map(option => <option key={option}>{option}</option>)}
        {custom && <option>{custom}</option>}
      </select>
    </Field>
    {other && <Field label={custom + " " + label.toLowerCase()}>
      <input value={value || ""} maxLength={limit} onChange={e => change(e.target.value)} />
    </Field>}
  </div>;
}

function Address({ label, value, change }) {
  return <fieldset className="profile-address">
    <legend>{label}</legend>
    <div className="profile-grid">
      {[["unit", "Unit / apartment", 40], ["street", "Street address", 180], ["suburb", "Suburb / city", 100],
        ["state", "State / territory", 80, "states"], ["postcode", "Postcode", 20], ["country", "Country", 100, "countries"]]
        .map(([key, name, limit, list]) => <Field key={key} label={name}>
          <input value={value?.[key] || ""} list={list} maxLength={limit}
            onChange={e => change({...value, [key]: e.target.value})} />
        </Field>)}
    </div>
  </fieldset>;
}

function BirthDateNote({ files, birth, original, useBirth }) {
  const source = sortedFiles(files).find(f => f.kind === "Actual" && f.date_of_birth);
  const different = files.filter(f => (f.date_of_birth || "") !== birth);
  if (!birth && !original && source)
    return <p className="profile-note">Recorded in {source.name} · {shortDate(source.date_of_birth)}.{" "}
      <button type="button" className="link" onClick={() => useBirth(source.date_of_birth)}>Use this date</button></p>;
  if (!files.length || (!different.length && birth === original)) return null;
  return <p className="profile-note" role="status">
    {different.length > 0 && "Different or missing birth date in " + different.slice(0, 3).map(f => f.name).join(", ")
      + (different.length > 3 ? " and " + (different.length - 3) + " more" : "") + ". "}
    Existing financial files and saved decisions will stay unchanged.
  </p>;
}

function ProfileFields({ initial, groups, save, close, busy, setBusy, dirty, reviewOnly }) {
  const [draft, setDraft] = useState(initial?.contact || {});
  const [groupText, setGroupText] = useState((initial?.groups || []).join(", "));
  const [same, setSame] = useState(!initial?.contact.postal_address);
  const [error, setError] = useState("");
  const values = groupText.split(",").map(s => s.trim()).filter(Boolean);
  function update(key, value) {
    dirty.current = true;
    setDraft(d => ({...d, [key]: value}));
  }
  const birth = draft.date_of_birth || "";
  const age = ageOn(birth);
  const input = (key, label, props = {}) => <Field label={label}>
    <input {...props} value={draft[key] ?? ""} onChange={e => update(key, e.target.value)} />
  </Field>;
  const choice = (key, label, options, custom, limit) => <Choice {...{label, options, custom, limit}}
    value={draft[key]} change={v => update(key, v)} />;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const contact = {...draft, first_name: draft.first_name.trim(), last_name: (draft.last_name || "").trim(),
      groups: reviewOnly ? initial.groups : values, postal_address: same ? null : draft.postal_address || {}};
    for (const key of ["date_of_birth", "client_since", "next_review_date"]) contact[key] ||= null;
    for (const key of ["expected_retirement_age", "dependants"])
      contact[key] = contact[key] === "" || contact[key] == null ? null : Number(contact[key]);
    if (initial) contact.version = initial.version;
    setBusy(true);
    setError("");
    try { await save(contact); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const reviewDate = input("next_review_date", "Next review date", {type: "date", max: "9999-12-31"});
  return <form autoComplete="off" onSubmit={submit} onChange={() => { dirty.current = true; }}>
    {reviewOnly ? reviewDate : <div className="profile-scroll">
      <Suggestions id="countries" values={countries} />
      <Suggestions id="languages" values={languages} />
      <Suggestions id="states" values={states} />
      <Suggestions id="referrals" values={["Existing client", "Website", "Professional referral", "Event", "Social media"]} />
      <section>
        <div className="profile-section-head"><h3>Basic information</h3><span>Only first name is required.</span></div>
        <div className="profile-grid profile-identity">
          {choice("title", "Title", ["Mr", "Mrs", "Ms", "Miss", "Mx", "Dr", "Prof"], "Other", 40)}
          {input("first_name", "First name *", {required: true, maxLength: 90, pattern: ".*\\S.*", title: "Enter the client’s first name."})}
          {input("last_name", "Last name", {maxLength: 90})}
          {input("preferred_name", "Preferred name", {maxLength: 90})}
        </div>
        <div className="profile-grid">
          <div className="profile-birth">
            {input("date_of_birth", "Date of birth", {type: "date", max: today()})}
            <output aria-live="polite">{age != null && "Age " + age}</output>
          </div>
          {input("phone", "Mobile number", {type: "tel", maxLength: 48, pattern: ".*[0-9].*", title: "Include the phone number’s digits."})}
          {input("email", "Email address", {type: "email", maxLength: 254})}
        </div>
        {initial && <BirthDateNote files={initial.files} birth={birth} original={initial.contact.date_of_birth || ""}
          useBirth={date => update("date_of_birth", date)} />}
      </section>
      <section>
        <h3>Personal details</h3>
        <div className="profile-grid">
          {choice("gender", "Gender", ["Male", "Female", "Non-binary", "Prefer not to say"], "Self-described", 80)}
          {choice("relationship_status", "Relationship status", ["Single", "Married", "De facto", "Separated", "Divorced", "Widowed"])}
          {input("dependants", "Number of dependants", {type: "number", min: 0, max: 999})}
          {input("nationality", "Nationality", {maxLength: 100})}
          {input("country_of_residence", "Country of residence", {list: "countries", maxLength: 100})}
          {input("preferred_language", "Preferred language", {list: "languages", maxLength: 80})}
        </div>
      </section>
      <section>
        <h3>Contact preferences</h3>
        <div className="profile-grid profile-pairs">
          {input("alternative_phone", "Alternative phone", {type: "tel", maxLength: 48, pattern: ".*[0-9].*", title: "Include the phone number’s digits."})}
          {choice("preferred_contact_method", "Preferred contact method", ["Email", "Phone", "SMS"])}
          {choice("preferred_contact_time", "Preferred contact time", ["Morning", "Afternoon", "Evening"])}
          {choice("preferred_meeting_method", "Preferred meeting method", ["In person", "Online", "Phone"])}
        </div>
      </section>
      <section>
        <h3>Address details</h3>
        <Address label="Residential address" value={draft.residential_address} change={v => update("residential_address", v)} />
        <label className="postal-match">
          <input type="checkbox" checked={same} onChange={e => setSame(e.target.checked)} />
          Postal address is the same as residential address
        </label>
        {!same && <Address label="Postal address" value={draft.postal_address} change={v => update("postal_address", v)} />}
      </section>
      <section>
        <h3>Employment</h3>
        <div className="profile-grid profile-pairs">
          {choice("employment_status", "Employment status", ["Full-time", "Part-time", "Casual", "Self-employed", "Retired", "Not employed", "Student", "Other"])}
          {input("occupation", "Occupation", {maxLength: 120})}
          {input("employer", "Employer", {maxLength: 160})}
          {input("expected_retirement_age", "Expected retirement age", {type: "number", min: 0, max: 120})}
        </div>
        <p className="profile-note">New files use this retirement age unless the source file or meeting specifies another.</p>
      </section>
      <section>
        <h3>Client management</h3>
        <div className="profile-grid">
          {choice("client_status", "Client status", ["Prospect", "Active", "Inactive", "Archived"])}
          {input("client_since", "Client since", {type: "date", max: "9999-12-31"})}
          {reviewDate}
          {input("assigned_adviser", "Assigned adviser", {maxLength: 120})}
          {input("referral_source", "Referral source", {list: "referrals", maxLength: 120})}
          {groups.length > 0 && <Field label="Add an existing group">
            <select value="" onChange={e => setGroupText([...values, e.target.value].join(", "))}>
              <option value="">Choose group</option>
              {groups.filter(s => !values.some(v => v.toLowerCase() === s.toLowerCase())).map(s => <option key={s}>{s}</option>)}
            </select>
          </Field>}
          <Field label="Groups" span hint="Separate groups with commas. Enter a new name to create a group.">
            <input value={groupText} onChange={e => setGroupText(e.target.value)} />
          </Field>
          <Field label="Internal notes" span hint="Excluded from client decision summaries.">
            <textarea rows={3} maxLength={4000} value={draft.internal_notes || ""} onChange={e => update("internal_notes", e.target.value)} />
          </Field>
        </div>
      </section>
    </div>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="dialog-actions">
      <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
      <button className="btn primary" disabled={busy}>{busy ? "Saving…" : reviewOnly ? "Save review date" : initial ? "Save details" : "Create client"}</button>
    </div>
  </form>;
}

function EditProfile({ person, ...props }) {
  const { data, error, retry } = usePagedResults("/directory/" + person.id);
  if (error) return <p className="profile-load" role="alert">{error} <button className="link" onClick={retry}>Retry</button></p>;
  if (!data) return <p className="profile-load" role="status">Loading client details…</p>;
  return <ProfileFields initial={data} {...props} />;
}

export function ContactForm({ person, close, ...props }) {
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false);
  function requestClose() {
    if (!busy && (!dirty.current || window.confirm("Discard unsaved client details?"))) close();
  }
  const Body = person ? EditProfile : ProfileFields;
  return <Modal className={props.reviewOnly ? "" : "profile-dialog"} title={props.reviewOnly ? "Next review · " + person.name : person ? "Edit client details" : "Add individual client"}
    onClose={requestClose}>
    <Body {...props} person={person} busy={busy} setBusy={setBusy} dirty={dirty} close={requestClose} />
  </Modal>;
}
