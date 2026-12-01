---
title: "v2 in use: findings"
kind: punchlist
state: building
since: 2026-11-30
created: 2026-11-30
---

What using v2 on this repository's own roadmap has shown so far. Add a line when something gets in the way, and break a line out into its own item when it needs a design.

- [ ] `ranger state` takes an item out of the Inbox without putting it in a view, so it leaves both views and shows only as a flag. The command line has no way to place an item.
- [ ] an item with no plan of its own, such as a running record, reads "no design yet" in the queue.
- [ ] a capture written the v1 way, to `docs/future/roadmap/`, is ignored without a message. Agents in other repositories still capture that way.
- [ ] a stage accepted on a `not_clean` verdict has nowhere to say why. Stages 1 and 2 of ranger v2 read that way, and the reasons are only in the journal.
- [ ] flag reasons on roadmap cards and queue rows show only on hover.
- [ ] nothing groups an epic with the items it includes. They sort apart in a lane.
- [x] root discovery lives in the v1 workspace package and imports v2's. It has to move before v1 can be retired: [retire v1](../retire-v1/index.md)
- [ ] on Windows a backslash in an asset path skips the route's per-part checks. Vetoed for stage 2, and recorded here so it is not lost.
- [ ] watch whether queue order ever deliberately differs from the roadmap's order with each epic's stories slotted in. If it never does, ranger could compute the queue.
- [ ] when i edit or delete an item from the queue, completeing the edit or delete returns me to the roadmap; we should return to where i came from.