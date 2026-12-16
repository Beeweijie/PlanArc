import { useEffect, useState } from "react";
import { api } from "../../shared/api";

export function useFilePreview(plan, client, includeTrend = false) {
  const request = plan ? JSON.stringify(plan) : null;
  const [response, setResponse] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const {id, revision} = client;
  const fileId = plan?.id;
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(() => {
      api("/clients/" + id + "/preview?include_trend=" + includeTrend, "POST", JSON.parse(request)).then(
        result => { if (active) setResponse({request, id, fileId, revision, attempt, result}); },
        error => { if (active) setResponse({request, id, fileId, revision, attempt, error:error.message}); }
      );
    }, 150);
    return () => { active = false; clearTimeout(timer); };
  }, [request, id, fileId, revision, attempt, includeTrend]);
  const previous = response?.id === id && response.fileId === fileId ? response : null;
  const current = previous?.request === request && previous?.revision === revision && previous?.attempt === attempt ? previous : null;
  return {result:current ? current.result : previous?.result, error:current?.error,
    updating:Boolean(request && !current), retry: () => setAttempt(n => n + 1)};
}
