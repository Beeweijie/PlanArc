import React, {useEffect, useLayoutEffect, useRef, useState} from "react";
import "./actual-menu.css";

export function ActualMenu({label, trigger, actions, floating=false}) {
  const [open, setOpen] = useState(false);
  const [above,setAbove] = useState(false);
  function toggle() {
    const {top,bottom} = root.current.getBoundingClientRect();
    const space = window.innerHeight - bottom;
    setAbove(space < 16 + actions.length * 40 && top > space);
    setOpen(!open);
  }
  const root = useRef(null);
  // Keep row menus outside the scrollable case tree's clipping area.
  const popup = useRef(null);
  useLayoutEffect(() => {
    if (!open || !floating) return;
    const element = popup.current;
    element.showPopover();
    const rect = root.current.getBoundingClientRect();
    Object.assign(element.style, {
      position:"fixed", margin:"0", inset:"auto",
      right: Math.max(8, window.innerWidth - rect.right) + "px",
      [above ? "bottom" : "top"]: (above ? window.innerHeight - rect.top + 5 : rect.bottom + 5) + "px",
    });
    function close(event) {
      // Scrolling the trigger into view can dispatch after the menu opens.
      if (event.type === "scroll" && root.current?.getBoundingClientRect().top === rect.top) return;
      setOpen(false);
    }
    window.addEventListener("scroll",close,true);
    window.addEventListener("resize",close);
    return () => {
      window.removeEventListener("scroll",close,true);
      window.removeEventListener("resize",close);
    };
  }, [open, floating, above]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  return <div className="actual-menu" ref={root}
    onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}
    onKeyDown={e=>{
      if (e.key==="Escape") {
        setOpen(false);
        root.current.querySelector("button").focus();
      }
    }}>
    <button className={trigger?"statement-add":"btn"} aria-label={label} aria-expanded={open}
      onClick={toggle}>
      {trigger || <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        {[3,9,15].map(x=><circle key={x} cx={x} cy="9" r="1.5"/>)}
      </svg>}
    </button>
    {open && <div ref={popup} popover={floating ? "manual" : undefined} className={"actual-menu-list"+(above?" above":"")}>
      {actions.map(([title, action])=><button key={title} onClick={()=>{
        setOpen(false);
        root.current.querySelector("button").focus();
        action();
      }}>{title}</button>)}
    </div>}
  </div>;
}
