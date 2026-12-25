---
title: rename an item and repair its links
tags: [story]
state: horizon
since: 2026-12-21
created: 2026-11-30
---

Add a rename command that the operator and agents both use. It retitles an item, renames its directory to the new slug, and updates its entry in `.ranger/order.yaml` if ranked. Repair relative Markdown links in this project that point into the renamed directory, including links to its design, plan and stages.

## why

A title edit leaves the directory name in place. Renaming it by hand can leave a stale rank or a broken link.
