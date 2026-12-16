import React from "react";
import { Icon } from "../shared/ui";
import { initials } from "../shared/format";
import { routes } from "./routes";
import { defaultDirectoryView } from "../features/clients/ClientSearchFields";

export function Sidebar({loc, mobile, client: c, adviserName, summary, directoryError, refreshDirectory, go,
  setDirectoryView, setModal, meetingLogPage, globalPage, openGuide}) {
  const nav = (page, icon, {label=routes[page], clientId=loc.clientId, current=loc.page===page}={}) => (
    <button
      key={page}
      className={"nav-item " + (current ? "current" : "")}
      aria-current={current ? "page" : undefined}
      onClick={() => go(page, clientId, undefined, "", "")}
    >
      <Icon name={icon} />
      {label}
    </button>
  );
  return (
    <aside className={"rail " + (mobile ? "open" : "")}>
        <div className="rail-scroll">
          <div className="rail-brand">
            <img src="/planarc.svg" width="30" height="30" alt="" />
            PlanArc
          </div>
          <nav className="nav-group" aria-label="Adviser navigation">
            {nav("workspace", "grid")}
            {nav("clients", "users")}
            {nav("meetings", "meeting", {clientId:"", current:meetingLogPage})}
          </nav>
          {!globalPage && c && <nav className="nav-group client-group" aria-label={c.name + " navigation"}>
            <div className="nav-caption">Active client</div>
            <div className="rail-client-identity">
              <span className="avatar client-avatar">{initials(c.name)}</span>
              <div><b>{c.name}</b>
                {(c.phone || c.email) && <small title={c.phone || c.email}>{c.phone || c.email}</small>}
              </div>
            </div>
            {nav("overview", "user", {current:loc.page==="overview" && !loc.caseId})}
            {nav("cases", "briefcase", {current:!!loc.caseId || loc.page==="cases" || loc.page==="file"})}
            {nav("meetings", "meeting", {label:"Client meetings",current:loc.page==="meetings" && !loc.caseId})}
            {nav("compare", "compare", {label:"Compare client files", current:loc.page==="compare" && !loc.caseId})}
          </nav>}
          {summary?.favourites.length > 0 && <nav className="nav-group rail-favourites" aria-label="Favourite clients">
            <div className="nav-caption">Favourite clients</div>
            {summary.favourites.map(p=>{
              const peers = summary.favourites.filter(other=>other.id!==p.id && other.name.toLowerCase()===p.name.toLowerCase());
              const qualifier = peers.length > 0
                ? [p.phone,p.email].find(v=>v && peers.every(q=>q.phone!==v && q.email!==v)) || "ID " + p.id
                : "";
              return <button key={p.id} className="nav-item shortcut-client" onClick={()=>go("overview",p.id)}>
                <Icon name="star" size={15}/><span>{p.name}{qualifier ? <small>{qualifier}</small> : null}</span>
              </button>;
            })}
            {summary.favourite_count > summary.favourites.length && <button className="link rail-directory-link" onClick={()=>{
              if (go("clients",loc.clientId,"favourites")) setDirectoryView(defaultDirectoryView);
            }}>View all {summary.favourite_count} favourites <Icon name="chevron" size={13}/></button>}
          </nav>}
          {directoryError && <button className="link rail-directory-link" onClick={refreshDirectory}>Retry client shortcuts</button>}
        </div>
        <div className="rail-bottom">
          <a className="nav-item guide-link" href="/guide.html" onClick={openGuide}
            aria-label="User manual and five-minute quick start">
            <Icon name="notes" />
            <span><b>User manual</b><small>5-minute quick start</small></span>
            <span aria-hidden="true">→</span>
          </a>
          <button className="nav-item" onClick={() => setModal("help")}>
            <Icon name="help" />
            Help & shortcuts
          </button>
          <button className="profile" onClick={() => setModal("profile")}>
            <span className="avatar adviser-avatar">{initials(adviserName)}</span>
            <span>
              <b>{adviserName}</b>
              <small>Financial adviser</small>
            </span>
            <Icon name="down" size={15} />
          </button>
        </div>
      </aside>
  );
}
