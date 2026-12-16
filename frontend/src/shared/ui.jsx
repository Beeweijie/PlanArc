import React, { cloneElement, useEffect, useId, useRef } from "react";

const paths = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M18 15a4 4 0 0 1 3 4v2",
  meeting:
    "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M7 9h10 M7 13h6",
  user: "M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0 M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  file: "M4 6a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z M8 12h8 M8 16h5",
  compare: "M5 4v16 M12 4v16 M19 4v16 M3 8h4v5H3z M10 13h4v4h-4z M17 6h4v5h-4z",
  chevron: "m9 18 6-6-6-6",
  down: "m6 9 6 6 6-6",
  plus: "M12 5v14 M5 12h14",
  close: "M6 6l12 12 M18 6 6 18",
  calendar: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16",
  sliders: "M3 7h8 M15 7h6 M3 17h2 M9 17h12 M11 4v6 M6 14v6",
  wallet: "M4 7V5l13-2v4 M4 7h16v13H4z M15 11h6v5h-6z M17 13.5h.1",
  growth: "m3 16 6-6 4 3 8-9 M15 4h6v6",
  bank: "M3 8l9-5 9 5v2H3z M5 12v6 M10 12v6 M14 12v6 M19 12v6 M3 21h18",
  cash: "M3 6h18v12H3z M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0 M5.5 12h.1 M18.5 12h.1",
  house: "m3 11 9-8 9 8 M5 10v11h14V10 M9 21v-7h6v7",
  invest: "M4 20V5 M4 20h16 M8 16v-3 M13 16V9 M18 16V6",
  super: "M12 2 4 6v6c0 5 4 8 8 10 4-2 8-5 8-10V6z M8 12l3 3 5-6",
  loan: "M4 7h16v12H4z M4 11h16 M7 15h4",
  income: "M5 16v4h14v-4 M12 3v12 m-5-5 5 5 5-5",
  expense: "M5 16v4h14v-4 M12 15V3 m-5 5 5-5 5 5",
  arrow: "M4 12h15 m-5-5 5 5-5 5",
  check: "m4 12 5 5L20 6",
  checkcircle: "M21 11a9 9 0 1 1-5-8 M8 11l3 3 10-10",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9.2 9a3 3 0 1 1 5 2c-1.5.8-2.2 1.2-2.2 3 M12 17h.01",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  settings: "M4 7h16 M4 17h16 M8 4v6 M16 14v6",
  refresh:
    "M20 7v5h-5 M4 17v-5h5 M6 8a7 7 0 0 1 12-2l2 4 M4 14l2 4a7 7 0 0 0 12-2",
  copy: "M8 8h12v13H8z M5 16H3V3h12v2",
  swap: "M3 7h16 m-4-4 4 4-4 4 M21 17H5 m4-4-4 4 4 4",
  edit: "m15 5 4 4 M4 20l5-1L21 7l-4-4L5 15z",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  upload: "M12 16V3 m-5 5 5-5 5 5 M4 16v5h16v-5",
  notes: "M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h4",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M15 15l6 6",
  star: "m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6 M12 7h.01",
  pie: "M12 3v9h9 M20 15a8 8 0 1 1-11-11",
  mic: "M9 7a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v4 M8 22h8",
  briefcase: "M3 7h18v13H3z M8 7V4h8v3 M3 12c6 3 12 3 18 0 M10 13h4",
  layers: "m3 8 9-5 9 5-9 5z m0 5 9 5 9-5 m-18 5 9 5 9-5",
};
export function Icon({ name, size = 18, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name] || paths.file} />
    </svg>
  );
}
export function Modal({ title, subtitle, children, onClose, wide = false, className = "" }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const body = document.body;
    const overflow = body.style.overflow;
    body.style.overflow = "hidden";
    ref.current.focus();
    function key(e) {
      const dialogs = document.querySelectorAll(
        '[role="dialog"][aria-modal="true"]',
      );
      if (dialogs[dialogs.length - 1] !== ref.current) return;
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const items = Array.from(
        ref.current.querySelectorAll(
          'button:not(:disabled),input:not(:disabled),textarea,select,a[href],[tabindex="0"]',
        ),
      );
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1);
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === ref.current)
      ) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);
  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className={"dialog " + (wide ? "wide " : "") + className}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
      >
        <div className="dialog-head">
          <h2>{title}</h2>
          {subtitle && <span className="dialog-subtitle">{subtitle}</span>}
          <button
            className="icon-btn"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Field({ label, children, span = false, hint }) {
  const id = useId();
  return (
    <label htmlFor={id} className={"field " + (span ? "span" : "")}>
      <span id={id + "-label"}>{label}</span>
      {cloneElement(children, {
        id,
        "aria-labelledby": id + "-label",
        "aria-describedby": hint ? id + "-hint" : undefined,
      })}
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </label>
  );
}
export function Badge({ children, tone = "" }) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Empty({ title, children }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
