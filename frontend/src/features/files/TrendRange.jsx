import React from "react";

// Keep a February 29 balance anchored to the last day of February.
export function shiftYears(day, count) {
  if (!day) return "";
  const year = Number(day.slice(0, 4)) + count;
  if (year < 1) return "0001-01-01";
  if (year > 9999) return "9999-12-31";
  const prefix = String(year).padStart(4, "0");
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return prefix + (day.endsWith("-02-29") && !leap ? "-02-28" : day.slice(4));
}

export function TrendRange({side, value, change, options, day, setDay, min, max, disabled}) {
  return <div className="trend-range">
    <label>{side}
      <select aria-label={side} value={value} onChange={e => change(e.target.value)} disabled={disabled}>
        {options.map(([key, label, unavailable]) =>
          <option key={key} value={key} disabled={!!unavailable}>{label}</option>)}
      </select>
    </label>
    {value === "custom" && <input type="date" aria-label={side === "Past" ? "History starts" : "Forecast ends"}
      min={min} max={max} value={day} onChange={e => setDay(e.target.value)}/>}
  </div>;
}
