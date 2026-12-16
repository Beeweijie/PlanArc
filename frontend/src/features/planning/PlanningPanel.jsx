import React, { useState } from "react";
import { Field, Icon, Modal } from "../../shared/ui";
import { shortDate } from "../../shared/format";
import "./planning.css";
import { RetirementPayments } from "./RetirementPayments";

const currency = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  maximumFractionDigits: 2,
});
const dollars = (value) =>
  value == null ? "Pending" : currency.format(Number(value));
const day = (value) => (value ? shortDate(value) : "Pending");
const incomeKinds = [
  "Employment",
  "Net rent",
  "Investment income",
  "Government payment",
  "Other",
];
const ato = "https://www.ato.gov.au";

function NumberField({
  value,
  change,
  label,
  hint,
  min = 0,
  max,
  step = "any",
  required = false,
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        required={required}
        value={value ?? ""}
        onChange={(e) => change(e.target.value || null)}
      />
    </Field>
  );
}

function Fields({ data, update }) {
  return {
    number: (key, label, options = {}) => (
      <NumberField
        key={key}
        label={label}
        value={data[key]}
        change={(value) => update(key, value)}
        {...options}
      />
    ),
    date: (key, label) => (
      <Field label={label}>
        <input
          type="date"
          value={data[key] || ""}
          onChange={(e) => update(key, e.target.value || null)}
        />
      </Field>
    ),
    text: (key, label, maxLength = 160) => (
      <Field label={label}>
        <input
          maxLength={maxLength}
          value={data[key] || ""}
          onChange={(e) => update(key, e.target.value)}
        />
      </Field>
    ),
    select: (key, label, options) => (
      <Field label={label}>
        <select
          value={data[key] || options[0]}
          onChange={(e) => update(key, e.target.value)}
        >
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </Field>
    ),
    check: (key, label) => (
      <label className="planning-check">
        <input
          type="checkbox"
          checked={!!data[key]}
          onChange={(e) => update(key, e.target.checked)}
        />
        <span>{label}</span>
      </label>
    ),
    evidence: (label) => (
      <Field label={label} span>
        <textarea
          rows={2}
          maxLength={1000}
          value={data.evidence || ""}
          onChange={(e) => update("evidence", e.target.value)}
        />
      </Field>
    ),
  };
}

function TaxSettings({ data, update, file, year, section }) {
  const f = Fields({ data, update });
  if (section === "Assessment")
    return (
      <div className="form-grid">
        {f.number("assessment_fy", "Assessment FY starting July", {
          min: 1900,
          max: 9998,
          step: 1,
        })}
        {f.date("assessment_date", "Notice issue date")}
        {f.number("assessed_liability", "Assessed net tax before PAYG (AUD)", {
          min: -1e14,
          hint: "Use the signed liability after offsets and levies, before withholding and instalments.",
        })}
        {f.date("payment_date", "Payment or refund date")}
        {f.evidence("Assessment reference and supporting evidence")}
      </div>
    );
  if (section === "Adjustments")
    return (
      <>
        <p className="planning-help">
          Enter reviewed annual AUD amounts additional to the file's records and
          movements. For a property sale, use the net capital gain attributable
          to the contract year.
        </p>
        <div className="form-grid">
          {f.number(
            "net_capital_gain",
            "Net capital gain after losses and discounts",
          )}
          {f.number("additional_income", "Other assessable income")}
          {f.number(
            "additional_cash",
            "Additional cash received before personal tax",
          )}
          {f.number("additional_deductions", "Other confirmed deductions")}
          {f.number("payg_instalments", "Additional PAYG instalments paid")}
          {f.number("other_levies", "Other assessed levies and surcharges")}
          {f.number("nonrefundable_offsets", "Other non-refundable offsets")}
          {f.number("refundable_offsets", "Other refundable offsets")}
        </div>
      </>
    );
  return (
    <>
      <div className="form-grid">
        <NumberField
          label="Financial year starting July"
          value={data.fy_start ?? year}
          min={1900}
          max={9998}
          step="1"
          change={(v) => update("fy_start", v)}
        />
        {f.select("residency", "Australian tax residency", [
          "Pending",
          "Full-year resident",
          "Other or part-year",
        ])}
        {f.select("medicare", "Medicare levy treatment", [
          "Pending",
          "Full 2%",
          "Exempt",
          "Reviewed amount",
        ])}
        {data.medicare === "Reviewed amount" &&
          f.number("medicare_amount", "Reviewed Medicare levy (AUD)")}
        <Field label="Eligible for franking offsets">
          <select
            value={
              data.eligible_franking == null
                ? ""
                : String(data.eligible_franking)
            }
            onChange={(e) =>
              update(
                "eligible_franking",
                e.target.value === "" ? null : e.target.value === "true",
              )
            }
          >
            <option value="">Pending</option>
            <option value="true">Eligible</option>
            <option value="false">Ineligible</option>
          </select>
        </Field>
        {file.kind === "Plan" && f.evidence("Tax evidence and assumptions")}
      </div>
      <p className="planning-help">
        Resident adult estimates use the tax-free threshold and low income tax
        offset. Review Medicare reductions, surcharges, special offsets, super
        caps and any additional tax before confirming the year.
      </p>
      {f.check(
        "reviewed",
        "I have reconciled the full year's records, contribution receipts and adjustments. Blank adjustments are zero.",
      )}
    </>
  );
}

function RetirementSettings({ data, update, file, section }) {
  const f = Fields({ data, update });
  const accounts = data.funding_accounts || [];
  const incomes = data.income_sources || [];
  const amend = (key, rows, i, field, value) =>
    update(
      key,
      rows.map((row, j) => (i === j ? { ...row, [field]: value } : row)),
    );
  if (section === "Income")
    return (
      <>
        <p className="planning-help">
          Enter annual after-tax income in first retirement-year AUD. Include
          each source once. Use a return after distributions when the same
          investment pays income here.
        </p>
        {incomes.map((line, i) => {
          const set = (field, value) =>
            amend("income_sources", incomes, i, field, value);
          const item = Fields({ data: line, update: set });
          return (
            <fieldset className="planning-entry" key={i}>
              <legend>Income source {i + 1}</legend>
              <div className="form-grid">
                <Field label="Source name">
                  <input
                    required
                    maxLength={100}
                    value={line.name}
                    onChange={(e) => set("name", e.target.value)}
                  />
                </Field>
                {item.select("kind", "Income type", incomeKinds)}
                <Field label="Related financial record">
                  <select
                    value={line.record_id || ""}
                    onChange={(e) => set("record_id", e.target.value || null)}
                  >
                    <option value="">Manual assumption</option>
                    {file.records.map((r) => (
                      <option value={r.id} key={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {item.number("annual_net", "Annual net income (AUD)", {
                  required: true,
                })}
                {item.number("from_year", "First retirement year", {
                  min: 1,
                  max: 100,
                  step: 1,
                  required: true,
                })}
                {item.number("to_year", "Last year, if limited", {
                  min: line.from_year || 1,
                  max: 100,
                  step: 1,
                })}
              </div>
              <div className="planning-line-actions">
                {item.check("indexed", "Index with inflation")}
                <button
                  type="button"
                  className="back-link"
                  onClick={() =>
                    update(
                      "income_sources",
                      incomes.filter((_, j) => j !== i),
                    )
                  }
                >
                  Remove source
                </button>
              </div>
            </fieldset>
          );
        })}
        <button
          type="button"
          className="btn"
          onClick={() =>
            update("income_sources", [
              ...incomes,
              {
                name: "",
                kind: "Other",
                annual_net: null,
                from_year: 1,
                indexed: true,
              },
            ])
          }
        >
          <Icon name="plus" size={14} /> Add income source
        </button>
        <div className="planning-section-label">Government payments</div>
        <div className="form-grid">
          {f.select("pension_status", "Benefit assessment", [
            "Pending",
            "No payment assumed",
            "Verified payment",
            "Scenario assumption",
          ])}
          {f.date("pension_assessed_on", "Assessment date")}
          {[
            ["residence","Residence history",["Australian resident, living in Australia","Lifelong Australian resident, living in Australia","Other or unconfirmed"]],
            ["household","Household or partner status",["Single","Single; no dependants","Partnered","Other or unconfirmed"]],
            ["housing","Housing arrangement",["Owner-occupied principal home","Renter","Other or unconfirmed"]],
          ].map(([key,label,options]) => data.single_homeowner_check ?
            <Field key={key} label={label}><select value={data[key] || ""} onChange={e=>update(key,e.target.value)}>
              <option value="">Select profile</option>
              {[...new Set([...options,...(data[key] ? [data[key]] : [])])].map(v=><option key={v}>{v}</option>)}
            </select></Field> : f.text(key,label))}
          {f.number("assessable_assets", "Assessable assets (AUD)")}
          {f.number("assessable_income", "Annual assessable income (AUD)")}
          {f.evidence("Benefit evidence and income assumptions")}
        </div>
        {f.check(
          "single_homeowner_check",
          "Check against 20 Sep 2026 single homeowner rates. I confirm one exempt home, standard resident eligibility, ordinary deemed financial assets, personal possessions and no assessable debts, other assessable income or special rules.",
        )}
        {f.check(
          "income_reviewed",
          "Retirement income is complete, including any years with zero income.",
        )}
      </>
    );
  if (section === "Funding") {
    const eligible = file.records.filter((r) =>
      ["Cash", "Super", "Investments"].includes(r.kind),
    );
    const unused = eligible.filter(
      (r) => !accounts.some((row) => row.record_id === r.id),
    );
    return (
      <>
        <p className="planning-help">
          Accounts fund spending in the order below. Leave the retirement
          balance blank to use the file projection. Confirm each super release
          date and the applicable pension minimum.
        </p>
        {accounts.map((line, i) => {
          const record = eligible.find((r) => r.id === line.record_id);
          const item = Fields({
            data: line,
            update: (field, value) =>
              amend("funding_accounts", accounts, i, field, value),
          });
          return (
            <fieldset className="planning-entry" key={line.record_id}>
              <legend>
                {i + 1}. {record?.name || "Unavailable account"}
              </legend>
              <div className="form-grid">
                {item.number(
                  "at_retirement",
                  "Retirement balance override (AUD)",
                )}
                {item.date("access_date", "Funds available from")}
                {record?.kind === "Super" &&
                  item.number(
                    "minimum_draw_pct",
                    "Confirmed annual minimum withdrawal (%)",
                    { max: 100 },
                  )}
              </div>
              <div className="planning-line-actions">
                <button
                  type="button"
                  disabled={i === 0}
                  className="back-link"
                  onClick={() => {
                    const sorted = accounts.slice();
                    [sorted[i - 1], sorted[i]] = [sorted[i], sorted[i - 1]];
                    update("funding_accounts", sorted);
                  }}
                >
                  Move earlier
                </button>
                <button
                  type="button"
                  className="back-link"
                  onClick={() =>
                    update(
                      "funding_accounts",
                      accounts.filter((_, j) => i !== j),
                    )
                  }
                >
                  Remove account
                </button>
              </div>
            </fieldset>
          );
        })}
        <Field label="Add funding account">
          <select
            value=""
            disabled={!unused.length}
            onChange={(e) =>
              update("funding_accounts", [
                ...accounts,
                { record_id: e.target.value },
              ])
            }
          >
            <option value="">
              {unused.length
                ? "Select an account"
                : "No more available accounts"}
            </option>
            {unused.map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        {f.check(
          "funding_reviewed",
          "The account list and withdrawal order are complete.",
        )}
      </>
    );
  }
  return (
    <>
      <div className="form-grid">
        {f.date("retirement_date", "Retirement projection start")}
        {f.number("years", "Retirement duration (years)", {
          min: 1,
          max: 100,
          step: 1,
        })}
        {f.date("date_of_birth", "Date of birth")}
        {f.number("retirement_age", "Retirement age if start date is blank", {
          min: 0,
          max: 120,
          step: 1,
        })}
        {f.number("annual_target", "Annual spending in today's AUD")}
        {f.number("one_off", "First-year additional spending in today's AUD")}
        {f.number("inflation_pct", "Annual inflation (%)", {
          min: -99.99,
          max: 100,
        })}
        {f.number("net_return_pct", "Annual net nominal return (%)", {
          min: -99.99,
          max: 100,
        })}
        {f.number("cash_reserve", "Minimum cash reserve in today's AUD")}
        {f.number("terminal_target", "Capital to retain at end in today's AUD")}
      </div>
      <p className="planning-help">
        Today's AUD use the file balance date. The annual return is after tax
        and fees. Spending is funded at year end.
      </p>
    </>
  );
}

export function SettingsDialog({ file, area, year, close, save, notify, draftSide }) {
  const [original] = useState(file);
  const [draft, setDraft] = useState(() => ({ ...original.planning?.[area] }));
  const tax = area === "tax";
  const sections = tax
    ? [
        "Financial year",
        "Adjustments",
        ...(file.kind === "Actual" ? ["Assessment"] : []),
      ]
    : ["Goals", "Income", "Funding"];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }));
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await save({
        ...original,
        planning: { ...original.planning, [area]: draft },
      });
      notify?.(draftSide ? "Assumptions applied. Save the file to keep these changes." : tax ? "Tax settings saved." : "Retirement settings saved.");
      close();
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={draftSide ? draftSide + " retirement assumptions · " + file.name : tax ? "Edit tax settings" : "Edit retirement settings"}
      onClose={() => {
        if (!busy) close();
      }}
      wide
    >
      <form onSubmit={submit} className="planning-form">
        <div className="planning-settings-body">
          {sections.map(section => (
            <section key={section}>
              <h3>{section}</h3>
              {tax
                ? <TaxSettings file={file} data={draft} update={update} year={year} section={section} />
                : <RetirementSettings file={file} data={draft} update={update} section={section} />}
            </section>
          ))}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" disabled={busy} className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? "Saving…" : draftSide ? "Apply to draft" : "Save settings"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Results({ entries }) {
  return (
    <dl className="planning-results">
      {entries.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TaxReport({ result }) {
  const liability = result.balance_due;
  return (
    <>
      <Results
        entries={[
          ["Taxable income", dollars(result.taxable_income)],
          ["Personal tax liability", dollars(result.personal_tax)],
          ["Tax already paid", dollars(result.tax_paid)],
          [
            Number(liability) < 0 ? "Refund due" : "Balance payable",
            dollars(liability == null ? null : Math.abs(Number(liability))),
          ],
          ["Super contributions tax", dollars(result.super_tax)],
          [
            "Income cash after final personal tax",
            dollars(result.after_tax_cash),
          ],
        ]}
      />
      <section className="planning-details">
        <h3>Assessment calculation</h3>
        <Results
          entries={[
            ["Known assessable income", dollars(result.assessable_income)],
            ["Known deductions", dollars(result.deductions)],
            ["Resident scale tax", dollars(result.base_tax)],
            ["Low income tax offset", dollars(result.lito)],
            ["Medicare levy", dollars(result.medicare)],
            ["Eligible franking credits", dollars(result.franking)],
            ["Estimated liability", dollars(result.estimate)],
            ["Notice of assessment", dollars(result.assessed)],
            ["PAYG withheld", dollars(result.withheld)],
            ["PAYG instalments", dollars(result.instalments)],
            ["Income cash received", dollars(result.cash_received)],
            ["Concessional contributions", dollars(result.concessional)],
            ["General concessional cap", dollars(result.concessional_cap)],
          ]}
        />
        <p className="planning-help">
          Cash after final tax adds withholding back to recorded net income
          receipts, then deducts the year's personal liability. Instalments
          reduce the remaining settlement.
        </p>
        {result.rows?.length > 0 && (
          <table className="planning-table">
            <thead>
              <tr>
                <th>Record</th>
                <th>Tax treatment</th>
                <th>FY amount</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r, i) => (
                <tr key={i}>
                  <th>{r.name}</th>
                  <td>{r.kind}</td>
                  <td>{dollars(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {result.notes?.map((note) => (
          <p className="planning-help" key={note}>
            {note}
          </p>
        ))}
        <div className="planning-links">
          <a
            href={ato + "/tax-rates-and-codes/tax-rates-australian-residents"}
            target="_blank"
            rel="noreferrer"
          >
            ATO resident rates
          </a>
          <a
            href={
              ato +
              "/tax-rates-and-codes/key-superannuation-rates-and-thresholds/contributions-caps"
            }
            target="_blank"
            rel="noreferrer"
          >
            ATO contribution caps
          </a>
        </div>
      </section>
    </>
  );
}

function RetirementReport({ result, settings }) {
  const complete = result.closing_capital != null;
  const accountNames = Object.fromEntries(
    (result.accounts || []).map((r) => [r.id, r.name]),
  );
  return (
    <>
      <RetirementPayments result={result} settings={settings} />
      <Results
        entries={[
          ["First-year spending target", dollars(result.target_nominal)],
          ["First-year net external income", dollars(result.external_income)],
          ["First-year required withdrawal", dollars(result.required_draw)],
          ["Required capital · today's AUD", dollars(result.target_capital)],
          ["Closing capital · today's AUD", dollars(result.closing_capital)],
          [
            "First unfunded year end",
            result.first_shortfall_date
              ? day(result.first_shortfall_date)
              : complete
                ? "Fully funded"
                : "Pending",
          ],
        ]}
      />
      <section className="planning-details">
        <h3>Capital assumptions and funding accounts</h3>
        <Results
          entries={[
            ["Today's purchasing power at", day(result.basis_date)],
            ["Retirement starts", day(result.retirement_date)],
            ["Horizon ends", day(result.horizon_end)],
            [
              "Annual real net return",
              result.real_rate_pct == null
                ? "Pending"
                : Number(result.real_rate_pct) + "%",
            ],
            ["Retirement opening capital", dollars(result.opening_capital)],
            [
              "Lifetime unmet spending · today's AUD",
              dollars(result.lifetime_shortfall),
            ],
            [
              "Unfunded terminal goal · today's AUD",
              dollars(result.terminal_gap),
            ],
          ]}
        />
        <p className="planning-help">
          Required capital discounts net spending and the terminal target using
          the real net return. The annual schedule applies account access dates,
          pension minimums, the cash reserve and the selected withdrawal order.
        </p>
        {result.accounts?.length > 0 && (
          <table className="planning-table">
            <thead>
              <tr>
                <th>Account in withdrawal order</th>
                <th>Available from</th>
                <th>Retirement opening</th>
                <th>Closing · today's AUD</th>
              </tr>
            </thead>
            <tbody>
              {result.accounts.map((row) => (
                <tr key={row.id}>
                  <th>{row.name}</th>
                  <td>
                    {row.available_from
                      ? day(row.available_from)
                      : "At retirement"}
                  </td>
                  <td>{dollars(row.opening)}</td>
                  <td>{dollars(row.closing_today)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="planning-links">
          <a
            href="https://www.servicesaustralia.gov.au/who-can-get-age-pension?context=22526"
            target="_blank"
            rel="noreferrer"
          >
            Age Pension eligibility
          </a>
        </div>
      </section>
      {result.rows?.length > 0 && (
        <section className="planning-details">
          <h3>Annual cash flow and withdrawals</h3>
          <table className="planning-table">
            <thead>
              <tr>
                <th>Year ending</th>
                <th>Net income</th>
                <th>Spending</th>
                <th>Drawn from accounts</th>
                <th>Unmet</th>
                <th>Closing · today's AUD</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.year}>
                  <th>{day(row.date)}</th>
                  <td>{dollars(row.income)}</td>
                  <td>{dollars(row.target)}</td>
                  <td>
                    {dollars(row.withdrawals)}
                    {Object.entries(row.draws).map(([id, value]) => (
                      <small key={id}>
                        {accountNames[id]} · {dollars(value)}
                      </small>
                    ))}
                  </td>
                  <td>{dollars(row.gap)}</td>
                  <td>{dollars(row.closing_today)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

export function PlanningPanel({
  file,
  report,
  savePlan,
  notify,
  readOnly = false,
  initialArea = "tax",
}) {
  const [area, setArea] = useState(initialArea);
  const [editing, edit] = useState(false);
  const tax = area === "tax";
  const result = report?.[area];
  return (
    <section
      className="planning-panel"
      aria-label="Tax and retirement analysis"
    >
      <div className="planning-options">
        {[
          ["tax", "Personal tax"],
          ["retirement", "Retirement"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={area === key}
            onClick={() => setArea(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="planning-heading">
        <div>
          <h2>{tax ? "Personal income tax" : "Retirement income"}</h2>
          <p>
            {tax
              ? [
                  result?.financial_year && "FY " + result.financial_year,
                  result?.source,
                  "AUD",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "First-year amounts in retirement-date AUD"}
          </p>
        </div>
        <button className="btn" disabled={readOnly} onClick={() => edit(true)}>
          <Icon name="sliders" size={15} />
          {tax ? "Edit tax settings" : "Edit retirement settings"}
        </button>
      </div>
      {result ? (
        <>
          {tax ? (
            <TaxReport result={result} />
          ) : (
            <RetirementReport result={result} settings={file.planning.retirement} />
          )}
          {result.issues?.length > 0 && (
            <section className="planning-details planning-pending">
              <h3>Pending information ({result.issues.length})</h3>
              <ul>
                {result.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p role="status" className="planning-help">
          Waiting for the file calculation.
        </p>
      )}
      {editing && (
        <SettingsDialog
          key={file.id + area}
          file={file}
          area={area}
          year={report?.tax?.fy_start}
          save={savePlan}
          notify={notify}
          close={() => edit(false)}
        />
      )}
    </section>
  );
}

export default PlanningPanel;
