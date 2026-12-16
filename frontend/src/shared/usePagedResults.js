import { useEffect, useState } from "react";
import { api } from "./api";

export function usePagedResults(url, revision = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const key = url + "|" + revision + "|" + attempt;
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      api(url).then(data => { if (live) setResult({key, data}); },
        error => { if (live) setResult({key, error:error.message}); });
    }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [url, key]);
  return { ...(result?.key === key ? result : {}), retry: () => setAttempt(n => n + 1) };
}
