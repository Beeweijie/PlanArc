import React from "react";
import { Field, Icon } from "../../shared/ui";
import { money, shortDate, uid } from "../../shared/format";
import "./advice-workspace.css";

export function goalError(goals = []) {
  const validYear = value => Number.isInteger(Number(value)) && value >= 1 && value <= 100;
  for (const goal of goals) {
    if (!goal.name.trim()) return "Enter a name for each spending goal.";
    if (goal.annual_amount == null || goal.annual_amount === "" || !Number.isFinite(Number(goal.annual_amount)) || goal.annual_amount < 0 || goal.annual_amount > 1e14)
      return "Enter a non-negative annual amount for each goal, or remove the goal.";
    if (!validYear(goal.start_year) || !validYear(goal.duration)) return "Use whole years between 1 and 100 for the start and duration.";
  }
  return "";
}

export function goalDescription(goal) {
  const end = Number(goal.start_year) + Number(goal.duration) - 1;
  const period = Number(goal.duration) === 1 ? "year " + goal.start_year : "years " + goal.start_year + "–" + end;
  return money(goal.annual_amount) + (Number(goal.duration) === 1 ? " once" : " per year") + " · Retirement " + period;
}

export function SpendingGoals({goals = [], change, horizon}) {
  function update(id, key, value) {
    change(goals.map(goal => goal.id === id ? {...goal, [key]:value} : goal));
  }
  return <div className="spending-goals">
    {goals.map((goal, index) => <fieldset className="goal-entry" key={goal.id}>
      <legend>Spending goal {index + 1}</legend>
      <div className="goal-title-row">
        <Field label="Goal name"><input required maxLength={100} value={goal.name}
          placeholder="e.g. Retirement travel" onChange={e => update(goal.id, "name", e.target.value)}/></Field>
        <button type="button" className="icon-btn" aria-label={"Remove " + (goal.name || "goal " + (index + 1))}
          onClick={() => change(goals.filter(item => item.id !== goal.id))}><Icon name="close" size={16}/></button>
      </div>
      <div className="goal-numbers">
        <Field label="Extra AUD / year"><input required type="number" min="0" max="100000000000000" step="0.01"
          value={goal.annual_amount ?? ""} onChange={e => update(goal.id, "annual_amount", e.target.value)}/></Field>
        <Field label="Start year"><input required type="number" min="1" max="100" value={goal.start_year}
          onChange={e => update(goal.id, "start_year", e.target.value)}/></Field>
        <Field label="Years to fund"><input required type="number" min="1" max="100" value={goal.duration}
          onChange={e => update(goal.id, "duration", e.target.value)}/></Field>
      </div>
      {horizon && Number(goal.start_year) + Number(goal.duration) - 1 > horizon &&
        <small>Only retirement years 1–{horizon} are projected.</small>}
    </fieldset>)}
    <button type="button" className="link" disabled={goals.length >= 50}
      onClick={() => change([...goals, {id:uid(), name:"", annual_amount:"", start_year:1, duration:1}])}>
      <Icon name="plus" size={15}/> Add spending goal
    </button>
  </div>;
}

export function BudgetEditor({file, change, disabled = false}) {
  const settings = file.planning.retirement;
  function update(key, value) {
    change({...file.planning, retirement:{...settings, [key]:value}});
  }
  return <fieldset className="budget-editor" disabled={disabled}>
    <legend>Retirement spending</legend>
    <Field label="Base annual budget (AUD)" hint={"At " + shortDate(file.as_of) + " prices. Year 1 starts at retirement."}>
      <input type="number" min="0" step="0.01" value={settings.annual_target ?? ""}
        onChange={e => update("annual_target", e.target.value === "" ? null : e.target.value)}/>
    </Field>
    <Field label="Annual Super withdrawal (AUD)" hint="At the same prices. Leave blank to draw as needed. Minimums and access dates still apply.">
      <input type="number" min="0" step="0.01" placeholder="As needed" value={settings.annual_super_draw ?? ""}
        onChange={e => update("annual_super_draw", e.target.value === "" ? null : e.target.value)}/>
    </Field>
    <SpendingGoals goals={settings.goals} horizon={settings.years} change={goals => update("goals", goals)}/>
  </fieldset>;
}
