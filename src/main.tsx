import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { api } from "../convex/_generated/api";
import { forget, hasSnapshot, hydrate } from "./lib/cache";
import { SAMPLE } from "./lib/sample";
import { watchForUpdates } from "./lib/update";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

const router = createRouter({ routeTree, defaultPreload: "intent", scrollRestoration: true });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

/**
 * A crash while a snapshot is in play may be the snapshot's doing, and it would crash the same way on every
 * visit. Drop it and start once more from the network. Once per tab, so a real bug cannot loop.
 */
function recover(error: unknown) {
  console.error(error);
  try {
    if (!hasSnapshot() || sessionStorage.getItem("shelf-recovered")) return;
    sessionStorage.setItem("shelf-recovered", "1");
    void forget().then(() => location.reload());
  } catch {
    /* storage unavailable: nothing was cached either */
  }
}

// The snapshot is read before the first render, so that render already has the shelf in it.
void hydrate().then(() =>
  // Caught too: the router wraps every route in an error boundary, which would otherwise keep showing the crash.
  createRoot(document.getElementById("root")!, { onUncaughtError: recover, onCaughtError: recover }).render(
    <StrictMode>
      <ConvexAuthProvider
        client={convex}
        api={{ refreshSession: api.auth.refreshSession, signOut: api.auth.signOut, isAuthenticated: api.auth.isAuthenticated }}
      >
        <RouterProvider router={router} />
      </ConvexAuthProvider>
    </StrictMode>,
  ),
);

// Production only: the app shell is served from this device, then refreshed in the background (public/sw.js).
// An app left open is moved onto a new deploy when that interrupts nothing (src/lib/update.ts).
// The sample has neither: it is a demo to look at, not an app to install.
if (import.meta.env.PROD && !SAMPLE && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
  watchForUpdates({ router, sending: () => convex.connectionState().hasInflightRequests });
}
