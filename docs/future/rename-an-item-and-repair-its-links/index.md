---
title: rename an item and repair its links
tags: [story]
state: horizon
since: 2026-12-21
created: 2026-11-30
---

Add a rename command that the operator and agents both use. It retitles an item, renames its directory to the new slug, and updates its entry in `.ranger/order.yaml` if ranked. Repair typed links and body links in the project. Show links into the item from other projects for their owners to fix.

## why

A title edit leaves the directory name in place. Renaming it by hand can leave a stale rank or a broken link.
