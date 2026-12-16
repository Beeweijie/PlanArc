import React from "react";
import { Field } from "../../shared/ui";

const blankSearch = { name: "", phone: "", email: "" };
export const defaultDirectoryView = {fields:blankSearch, group:"", page:1};

export function ClientSearchFields({fields, change}) {
  return <div className="directory-search" role="search" aria-label="Find clients">
    {[["name","Name","First, last or preferred name"],["phone","Phone number","Full or partial number"],["email","Email address","Address or domain"]].map(([key,label,placeholder])=>
      <Field key={key} label={label}><input type={key==="phone"?"tel":"search"} value={fields[key]}
        placeholder={placeholder} onChange={e=>change({...fields,[key]:e.target.value})} /></Field>)}
  </div>;
}
