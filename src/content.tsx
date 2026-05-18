import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import styles from "./index.css?inline";

const container = document.createElement("div");
container.id = "workplace-clapback-root";
document.body.appendChild(container);

const shadow = container.attachShadow({ mode: "open" });

const styleEl = document.createElement("style");
// Replace :root with :host so Tailwind theme vars work inside Shadow DOM
styleEl.textContent = styles.replace(/:root/g, ":host");
shadow.appendChild(styleEl);

const inner = document.createElement("div");
shadow.appendChild(inner);

createRoot(inner).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
