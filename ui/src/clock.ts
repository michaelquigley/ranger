import { useEffect } from "react";
import { POLL_MS } from "./live";
import { shown } from "./where";

// useLiveClock runs tick on v1's quiet clock: every POLL_MS while Ranger
// is shown, and at once when it is shown again, whether the tab became
// visible or a host moved the address back to Ranger. tick must be
// stable across renders, or the clock restarts with every repaint.
export function useLiveClock(tick: () => void): void {
  useEffect(() => {
    let was = shown();
    const run = () => {
      if (shown()) tick();
    };
    const change = () => {
      const now = shown();
      if (now && !was) tick();
      was = now;
    };
    const timer = setInterval(run, POLL_MS);
    document.addEventListener("visibilitychange", change);
    window.addEventListener("hashchange", change);
    window.addEventListener("popstate", change);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("hashchange", change);
      window.removeEventListener("popstate", change);
    };
  }, [tick]);
}
