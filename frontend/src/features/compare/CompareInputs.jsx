import React from "react";
import {inputs} from "./comparisonModel";

export function CompareInputs({files}){
  const changes=inputs(files).filter(row=>row.changed);
  return <section className="cmp-inputs" aria-labelledby="input-differences">
    <table aria-labelledby="input-differences">
      <thead>
        <tr>
          <th scope="col"><h2 id="input-differences">Input differences <span>{changes.length}</span></h2></th>
          {files.map((file,i)=><th key={file.id} scope="col">
            <span className={"cmp-legend side-"+i}>{file.name}</span>
          </th>)}
        </tr>
      </thead>
      <tbody>
        {changes.map(row=><tr key={row.label}>
          <th scope="row">{row.label}</th>
          {row.values.map((value,i)=><td key={files[i].id}>{value}</td>)}
        </tr>)}
        {!changes.length&&<tr><td colSpan={3}>No differences in the compared inputs.</td></tr>}
      </tbody>
    </table>
  </section>;
}
