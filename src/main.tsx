import React from "react";
import ReactDOM from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import App from "./App";
import "./index.css";

const convexUrl: string | undefined = (import.meta as any).env?.VITE_CONVEX_URL;

const root = document.getElementById("root")!;

if (!convexUrl) {
  // Friendly message if Convex URL is missing
  root.innerHTML = `
    <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; padding: 24px; line-height: 1.5;">
      <h1 style="margin: 0 0 12px; font-size: 20px;">Missing Convex configuration</h1>
      <p style="margin: 0 0 8px;">Create a <code>.env</code> file in the project root and set:</p>
      <pre style="background:#f6f6f6; padding:12px; border-radius:8px; overflow:auto;">VITE_CONVEX_URL="https://YOUR-CONVEX-DEPLOYMENT.convex.cloud"</pre>
      <p style="margin: 8px 0 0;">Then run <code>npm run dev</code> again. For local development, run <code>npm run convex:dev</code> to get a dev URL.</p>
    </div>
  `;
} else {
  const convex = new ConvexReactClient(convexUrl);
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <ConvexProvider client={convex}>
        <App />
      </ConvexProvider>
    </React.StrictMode>
  );
}
