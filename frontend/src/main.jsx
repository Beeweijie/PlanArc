import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";

if (import.meta.env.MODE === "demo" && !location.hash) {
  location.replace("/guide.html");
} else {
  createRoot(document.getElementById("root")).render(<App />);
}
