import React, { useEffect, useRef, useState } from "react";

// One draft for all three fields lets focus move between them without losing edits.
export function useCaseWriting(active, saveCase, caseFlush) {
  const pending = useRef(null);
  const dirty = useRef({});
  const timer = useRef(null);
  const [draft, setDraft] = useState({});
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  function change(field, value) {
    dirty.current = {...dirty.current, [field]:value};
    setDraft(dirty.current);
    setStatus("Unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1200);
  }

  async function commit() {
    try {
      while (Object.keys(dirty.current).length) {
        const snapshot = dirty.current;
        const {objective, ...patch} = snapshot;
        if (objective !== undefined) patch.details = {title:active.title, objective};
        setStatus("Saving…");
        await saveCase(active.id, patch, true);
        // Keep typing that happened while the request was pending.
        const next = {...dirty.current};
        for (const key of Object.keys(snapshot)) {
          if (next[key] === snapshot[key]) delete next[key];
        }
        dirty.current = next;
        setDraft(next);
      }
      setError("");
      setStatus("Saved");
      return true;
    } catch (e) {
      setError(e.message);
      setStatus("Not saved");
      return false;
    } finally {
      pending.current = null;
    }
  }

  function flush() {
    clearTimeout(timer.current);
    if (pending.current) return pending.current;
    if (!Object.keys(dirty.current).length) return true;
    pending.current = commit();
    return pending.current;
  }

  function discard() {
    if (pending.current) return;
    clearTimeout(timer.current);
    dirty.current = {};
    setDraft({});
    setStatus("");
    setError("");
  }

  useEffect(() => {
    caseFlush.current = flush;
    return () => { caseFlush.current = null; };
  });

  useEffect(() => {
    function warn(event) {
      if (Object.keys(dirty.current).length) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener("beforeunload",warn);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload",warn);
    };
  }, []);

  function field(key) {
    return {
      value:draft[key] ?? active[key] ?? "",
      onChange:e => change(key, e.target.value),
      onBlur:flush,
      onKeyDown:e => {
        if (e.nativeEvent.isComposing) return;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          flush();
        }
      },
    };
  }

  const feedback = <span className="writing-status" role="status">{status}</span>;
  const warning = error && <div className="writing-error" role="alert">
    <span>{error} Your draft is still here.</span>
    <button className="link" onClick={flush}>Retry</button>
    <button className="link" onClick={discard}>Discard edits</button>
  </div>;
  return {field, feedback, warning};
}
