# One order, two views

Reviewed December 22, 2026.

An agent captures a sentence, then moves it to Pending with `ranger state`. Michael can find it in Pending on either the board or the table. The agent only had to edit the item. A second edit is useful when the agent has something to say about where the work belongs in the order.

## Order

Every item belongs to the collection. Its `state` in `index.md` determines its lane. The optional `docs/future/.ranger/order.yaml` ranks items across the whole project. Write one directory name per line.

```yaml
- alpha
- bravo
- charlie
- delta
```

Suppose Alpha and Charlie are in Horizon and the other two are in Pending. Move Alpha to Pending by changing its state and `since`. Pending now reads Alpha, Bravo, Delta. Alpha was already ahead of Bravo. Changing lanes made that preference visible. Moving Alpha back by hand restores its old place in Horizon.

Ranked items come first in every lane, including Inbox. Items without a line follow in date order. A project can run entirely on dates.

| Lane | Order among unranked items |
| --- | --- |
| Inbox, Horizon, Pending | Oldest capture first by `created` |
| Building, Evaluating | Newest arrival first by `since` |

Undated items follow dated ones. Break ties by slug. A request for attention belongs in Curation and leaves the order alone.

Roadmap keeps its columns in lifecycle order. Queue still opens with Evaluating, Building, Pending, Horizon and Inbox. Both show the same relative order within each lane. Filtering can hide an item and never changes its rank. This includes text matches and the Inbox. Remove the two membership controls and the flag for an item in neither view.

## Moving work

A reorder changes the shared order. A state change alone leaves that file untouched. A drag into another lane changes the state and, when the operator gives a position, places the item there. A move to a different position in the global list will also matter if the item changes lanes again.

On either view, point at the upper half of a card or row to drop before it, or the lower half to drop after it. A slate accent wraps around the target's top or bottom edge the way the red Git accent wraps around the left edge. On a target with uncommitted changes, both marks stay visible.

Drop on a lane's header or background to change lanes and keep the item's global rank. This works whether the lane is full, empty or filtered. Dropping on the current lane's header or background does nothing.

Try the example above with all four items in Pending. Hide Bravo with a filter. Drag Delta just **before Charlie**. Clear the filter and expect Alpha, Bravo, Delta, Charlie. Repeat from the original order, this time dropping Delta just **after Alpha**. Expect Alpha, Delta, Bravo, Charlie. The visible gap was the same. The item the operator dropped against and the side of that item determine which line moves where.

### The first drag

Now start without an order file. Pending reads Alpha, Bravo, Charlie, Delta by date. Drop Delta before Charlie. Writing Delta alone would put it first. Ranger writes the shortest list that gives Delta its chosen position and keeps the other items in their relative order.

```yaml
- alpha
- bravo
- delta
```

Alpha and Bravo now have a lasting rank too. Charlie still follows by date. This works even with Bravo hidden. Dropping Delta after Alpha instead would write only Alpha and Delta.

Use the full destination lane to decide which lines are needed. Beside a ranked neighbor, insert or move just the dragged item's line. In the unranked part of the lane, add the preceding unranked items in order through the dragged item and stop there. Keep existing ranks elsewhere in the project intact. A drop that leaves the item in place writes nothing.

## Working in a view

Open Roadmap on **Direction**, narrow it to the UI, open Queue on **Development**, and look for an editor defect. Switch back and find Roadmap still narrowed to the UI. Each view starts with its explicitly chosen default and keeps its own working filter. With no default it starts on **Everything**. Clearing a filter shows everything, even when the view has a default.

Try to keep the reading position across switches and item visits while the project is open. If that complicates navigation or loading, let the view open at the top. Restoring the filter matters more during the trial.

Search lives in the two views. Retire the separate Search page. Keep the active criteria in the URL and preserve the return from an item through Back, Save or Delete. In Mega, a trip to a conversation and back should leave the same filtered work in view. Change an item so it no longer matches and it drops out on return.

Every filter can be written on one line. Use a plain text field with completion. Clicking metadata adds a term and Alt-clicking excludes it. Show how much of the collection is visible. An empty filtered Inbox can still have captures waiting.

Select **Direction** and see its expression in brackets. Add a subsystem and the foundation folds down to its name.

```text
[ kind:epic OR tag:strategic ]
[ Direction ] subsystem:ui
```

Expand the name to inspect the expression. Edit inside it to work on a copy. The brackets belong to the presentation. The full expression is `(kind:epic OR tag:strategic) subsystem:ui`. Removing the foundation keeps the additional terms. Choosing another saved filter starts fresh. Save the complete expression under a name. Changes to Direction later leave that new filter intact.

## The expression

| Example | What it selects |
| --- | --- |
| `audio device` | Both words, in any order across the title and body |
| `"audio device"` | The phrase |
| `kind:defect subsystem:ui -tag:spike` | UI defects without the spike tag |
| `no:kind -state:inbox` | Work that left Inbox without a kind |
| `has:milestone` | Items with a milestone |
| `state:inbox OR (kind:epic AND -tag:spike)` | Every capture plus epics without the spike tag |

Group with parentheses. Exclusion binds first, then AND, then OR. Adjacent terms imply AND. Keep the current case-insensitive text matching. Start with state, kind, tag, subsystem, milestone and source. Test for both presence and absence of metadata.

Keep the names of derived properties flexible. Try questions Ranger can already answer, such as `has:design`, `has:plan`, `has:flags`, `is:ready` and `is:awaiting-acceptance`. The next pass over items may change that vocabulary. Explain an unknown term and leave it editable, including in a saved filter.

## Shared files and the terminal

Keep saved expressions and their defaults together in `.ranger/filters.yaml`. In this proposed format, Roadmap opens on Direction and Queue opens on everything.

```yaml
filters:
  Direction: 'kind:epic OR tag:strategic'
  Development: 'kind:story OR kind:defect OR kind:punchlist'
  Triage: 'no:kind -state:inbox'
defaults:
  roadmap: Direction
```

Bare `ranger roadmap` and `ranger queue` show everything. A fresh agent can see the whole project. Both commands take an expression or a saved name.

```sh
ranger queue --filter 'no:kind -state:inbox'
ranger roadmap --saved Direction
```

## Seam census

- **Selection and presentation.** One Go evaluator serves the CLI and the browser through the API. The browser owns the working text, completion, history and any scroll restoration. The same expression should find the same items in both clients.
- **Order and state.** Only the item supplies its lane. Keep the existing hash guards and surgical writes. Opening a project or applying a filter writes nothing.
- **Attention and rank.** Reading or accepting a stage can change what needs attention. Only an explicit placement changes rank.

## Trial conversion

The two existing lists contain different work and neither records a preference between items that never appeared together. Reconcile those preferences by hand before switching this checkout over. Michael will recreate any filters he wants as he uses the new views.

## Deferred and why

Keep the current item shape for this pass so we can judge the simpler collection on its own. Revisit the items before wider adoption. A separate lane selector such as `from:inbox` can wait for a case that `state:inbox` with grouping cannot express. Try a single saved foundation before adding composition by name.
