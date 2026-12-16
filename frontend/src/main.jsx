import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { watchSignOut } from "./shared/session";

if (import.meta.env.MODE === "demo" && !import.meta.env.VITE_DEMO_RELEASE && !location.hash) {
  location.replace("/guide.html");
} else {
  if (import.meta.env.VITE_DEMO_RELEASE) {
    if (!location.hash) history.replaceState(null, "", "/#workspace");
    watchSignOut();
  }
  createRoot(document.getElementById("root")).render(<App />);
}
