import { signedOut } from "./session.js";

export async function api(path, method = "GET", body) {
  const raw = body instanceof File;
  const audioTypes = {
    m4a: "audio/mp4",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    webm: "audio/webm",
    aac: "audio/aac",
    flac: "audio/flac",
  };
  const response = await fetch("/api" + path, {
    method,
    headers: {
      ...(import.meta.env?.VITE_DEMO_RELEASE && method !== "GET"
        ? {"X-PlanArc-Release": import.meta.env.VITE_DEMO_RELEASE} : {}),
      ...(body ? {
          "Content-Type": raw
            ? body.type.startsWith("audio/")
              ? body.type
              : audioTypes[body.name.split(".").at(-1).toLowerCase()] ||
                "application/octet-stream"
            : "application/json",
        } : {}),
    },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
  if (response.status === 204) return;
  if (import.meta.env?.VITE_DEMO_RELEASE && response.status === 401) {
    signedOut();
    throw Error("Sign in to PlanArc to continue.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw Error("The local service is unavailable. Please try again.");
  }
  if (!response.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : data.detail?.[0]?.msg || "The request could not be completed.",
    );
  return data;
}
