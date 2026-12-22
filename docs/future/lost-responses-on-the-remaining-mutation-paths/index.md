---
title: lost responses on the remaining mutation paths
state: inbox
created: 2026-12-21
---

When the browser's fetch rejects during a write, Ranger cannot tell whether the change was made. A v2 drag now handles this. A fault notice says the outcome is not known, the project reloads and the move is never resent. Other mutation paths still don't handle it.

These paths leave a rejected fetch uncaught and skip the outcome handling.

- v2 delete, `doDelete` in `ui/src/V2ItemPage.tsx`
- v2 capture, in `ui/src/CaptureModal.tsx`
- v1's board drag in `ui/src/App.tsx`, `finishDrag(await api.reorder(...))` and its siblings

`settle` in `ui/src/V2Filter.tsx` catches rejections when saving, renaming or removing a filter or changing a default. It shows the browser's error without explaining that the write may have succeeded.

Every path should share the same behavior:

- Say that the outcome is unknown and that the operator should check before trying again.
- Preserve recoverable work, such as typed capture text or an open draft.
- Reconcile with the checkout.
- Never automatically repeat the mutation.

The implementation approach is open. Mega's 502 `outcome_unknown` is an HTTP answer, so it already takes the ordinary fault path. This item covers only a rejected fetch.

Found during Mega's Ranger integration and the v2 drag fix of 2026-12-21. [NetworkError on a slow link](../networkerror-on-slow-link/index.md) is a related symptom on reads.
