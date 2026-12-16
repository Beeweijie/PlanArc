import React from "react";
import { destination, sampleClient, samples } from "./tourSteps";

export function Tour({loc, go, openGuide}) {
  const story = new URLSearchParams(location.search).get("tour");
  if (!Object.hasOwn(samples, story) || story !== loc.caseId || loc.clientId !== sampleClient) return null;
  const {steps} = samples[story];
  const index = steps.findIndex(([, , page, file = "", right]) =>
    page === loc.page && file === loc.fileId && (page !== "compare" || right === loc.rightId));
  if (index < 0) return null;
  const last = index === steps.length - 1;
  return <nav className="sample-tour" aria-label="Sample walkthrough">
    <div aria-live="polite"><b>{index + 1} / {steps.length} · {steps[index][0]}</b>{steps[index][1]}</div>
    {index > 0 && <button className="link" onClick={() => go(...destination(story, index - 1))}>Back</button>}
    {last ? <a href={story === "car" ? "/guide.html#add-goal" : "/guide.html#sample"} className="btn primary" onClick={openGuide}>Back to manual →</a> :
      <button className="btn primary" onClick={() => go(...destination(story, index + 1))}>
        Next · {steps[index + 1][0]} →
      </button>}
  </nav>;
}
