import { useEffect } from "react";
import { POLL_MS } from "./live";

// useLiveClock runs tick on v1's quiet clock: every POLL_MS while the tab
// is visible, and at once when it becomes visible again. tick must be
// stable across renders, or the clock restarts with every repaint.
export function useLiveClock(tick: () => void): void {
  useEffect(() => {
    const run = () => {
      if (document.visibilityState === "visible") tick();
    };
    const timer = setInterval(run, POLL_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [tick]);
}
