import React from "react";
import { Icon } from "../../shared/ui";
import { usePagedResults } from "../../shared/usePagedResults";
import "./client-directory.css";

import { ClientSearchFields, defaultDirectoryView } from "./ClientSearchFields";

const pageSize = 25;

export function FavouriteButton({ person, change, busy }) {
  const label = (person.favourite ? "Remove from favourites" : "Add to favourites") + " · " + person.name;
  return <button type="button" className="directory-star" aria-label={label} title={label}
    aria-pressed={person.favourite} disabled={busy} onClick={() => change(person)}>
    <Icon name="star" size={18} />
  </button>;
}

export function ClientDirectory({ view, setView, favourites, setFavourites, summary, refreshKey, onOpen, onAdd, onEdit, onStar, busy }) {
  const {fields, group, page} = view;
  const setPage = next => setView(v=>({...v, page:next}));
  const params = new URLSearchParams({...fields, group, favourite:String(favourites), page:String(page), size:String(pageSize)});
  const {data, error, retry} = usePagedResults("/directory?" + params, refreshKey);
  const filtered = Boolean(group || Object.values(fields).some(Boolean));
  function clear() { setView(defaultDirectoryView); }
  function scope(next) { setPage(1); setFavourites(next); }
  return <>
    <div className="page-heading"><div><h1>Clients</h1><p>Search by any combination of name, phone number and email.</p></div>
      <button className="btn primary" onClick={onAdd}><Icon name="plus" />Add client</button>
    </div>
    <section className="panel directory-panel" aria-label="Client directory">
      <ClientSearchFields fields={fields} change={next=>setView({...view,fields:next,page:1})} />
      <div className="directory-tools">
        <div className="directory-scope" role="group" aria-label="Client lists">
          <button aria-pressed={!favourites} onClick={()=>scope(false)}>All clients</button>
          <button aria-pressed={favourites} onClick={()=>scope(true)}><Icon name="star" size={15} />Favourites</button>
        </div>
        <label className="directory-group">Group <select aria-label="Group" value={group} onChange={e=>setView({...view,group:e.target.value,page:1})}>
          <option value="">All groups</option>
          {[...new Set([...(summary?.groups || []), ...(group ? [group] : [])])].map(s=><option key={s}>{s}</option>)}
        </select></label>
        {filtered && <button className="link" onClick={clear}>Clear filters</button>}
      </div>
      {error ? <p role="alert" className="directory-status">{error} <button className="link" onClick={retry}>Retry</button></p>
        : !data ? <p className="directory-status" role="status">Searching clients…</p>
        : data.total === 0 ? <div className="directory-status" role="status"><strong>{favourites && !filtered ? "No favourites yet" : "No matching clients"}</strong>
          <p>{favourites && !filtered ? "Use the star beside a client to keep them here and in the sidebar." : "Try fewer details or clear the filters."}</p></div>
        : <>
          <div className="table-scroll"><table className="directory-table">
            <thead><tr><th aria-label="Favourite"></th><th>Client name</th><th>Phone</th><th>Email</th><th>Groups</th><th aria-label="Actions"></th></tr></thead>
            <tbody>{data.items.map(p=><tr key={p.id}>
              <td><FavouriteButton person={p} change={onStar} busy={busy} /></td>
              <td><button className="directory-name" onClick={()=>onOpen(p.id)}>{p.name}</button>
                {p.preferred_name && <small className="directory-secondary">{p.preferred_name}</small>}</td>
              <td>{p.phone || p.alternative_phone || "—"}
                {p.phone && p.alternative_phone && <small className="directory-secondary">{p.alternative_phone}</small>}</td>
              <td>{p.email || "—"}</td><td>{p.groups.join(", ") || "—"}</td>
              <td><button className="link" aria-label={"Edit details for "+p.name} onClick={()=>onEdit(p)}>Edit</button></td>
            </tr>)}</tbody>
          </table></div>
          <div className="directory-paging">
            <span role="status">{(data.page-1)*pageSize+1}–{Math.min(data.total, data.page*pageSize)} of {data.total.toLocaleString("en-AU")} {data.total === 1 ? "client" : "clients"}</span>
            <button className="btn" disabled={data.page===1} onClick={()=>setPage(data.page-1)}>Previous</button>
            <button className="btn" disabled={data.page*pageSize>=data.total} onClick={()=>setPage(data.page+1)}>Next</button>
          </div>
        </>}
    </section>
  </>;
}
