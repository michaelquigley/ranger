---
title: lost responses on the remaining mutation paths
state: inbox
created: 2026-12-21
---

When the browser's fetch rejects during a write, Ranger cannot tell whether the change was made. A v2 drag now handles this. A fault notice says the outcome is not known, the project reloads and the move is never resent. Other mutation paths still don't handle it.

Four paths leave an uncaught rejection, such as `TypeError: Failed to fetch`, and skip the outcome path entirely:

- the v2 view control, `toggleView` in `ui/src/V2Surfaces.tsx`
- v2 delete, `doDelete` in `ui/src/V2ItemPage.tsx`
- v2 capture, in `ui/src/CaptureModal.tsx`
- v1's board drag in `ui/src/App.tsx`, `finishDrag(await api.reorder(...))` and its siblings

v2 saved-search save and remove, in `ui/src/V2Search.tsx` and `ui/src/V2Shell.tsx`, do catch the rejection. They show the browser's bare error as a fault and don't say that the outcome is unknown.

Every path should share the same behavior:

- Say that the outcome is unknown and that the operator should check before trying again.
- Preserve recoverable work, such as typed capture text or an open draft.
- Reconcile with the checkout.
- Never automatically repeat the mutation.

The implementation approach is open. Mega's 502 `outcome_unknown` is an HTTP answer, so it already takes the ordinary fault path. This item covers only a rejected fetch.

Found during mega's Ranger integration, stage 2, and the v2 drag fix of 2026-12-21. `networkerror-on-slow-link` is a related symptom on reads.
