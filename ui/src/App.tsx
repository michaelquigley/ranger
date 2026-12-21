import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { conventionForView, fetchProjects, makeApi, type Board, type Card, type Conflict, type Outcome, type ProjectIndex, type State } from "./api";
import { useLiveClock } from "./clock";
import { freshest } from "./live";
import { projectFromPath } from "./project";
import { ProjectSelector } from "./ProjectSelector";
import { anchorFor, positionAfterDrop, rankedAfterDrop } from "./reorder";
import {
  emptyFilters,
  filterBoard,
  isApplied,
  isFiltering,
  recognizeNo,
  toFilters,
  toSaved,
  toggleMilestone,
  toggleNo,
  toggleSubsystem,
  toggleTag,
  upsert,
  withoutName,
  type BoardFilters,
} from "./filter";
import type { SavedFilter } from "./api";
import { CardBody, LaneColumn } from "./LaneColumn";
import { ItemModal } from "./ItemModal";
import { CaptureModal } from "./CaptureModal";
import { V2Shell } from "./V2Shell";
import { CaptureIcon, RangerMark } from "./icons";
import { labelColor, subsystemColor } from "./labels";
import { embedded } from "./where";

// the project comes from the URL; the bare / consults the project index
// and lands on the default.
export default function App() {
  const project = projectFromPath(window.location.pathname);
  return project ? <ProjectRoute project={project} /> : <DefaultRedirect />;
}

// ProjectRoute reads the index once to learn the project's convention,
// then hands off: the v2 shell for a detected v2 project, available or
// not, whose load error then shows in the shell's body region. v1's
// board, as it always rendered, takes everything else: a v1 project, an
// unknown one, one whose convention could not be detected, and an index
// that fails. embedded, it asks the project itself rather than the index,
// so every request stays inside the one project, and a read that settles
// neither convention shows its failure with a retry instead of a shell.
export function ProjectRoute({ project }: { project: string }) {
  const [convention, setConvention] = useState<number | null | undefined>(undefined);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (embedded()) {
      conventionForView(project).then(setConvention, (err) => setFailure(err instanceof Error ? err.message : String(err)));
      return;
    }
    fetchProjects()
      .then((idx) => idx.projects.find((p) => p.name === project)?.convention ?? null)
      .then(setConvention, () => setConvention(null));
  }, [project, attempt]);
  if (failure) {
    const retry = () => {
      setFailure(null);
      setAttempt((n) => n + 1);
    };
    return (
      <div className="fatal">
        <p>
          ranger could not open {project}: {failure}
        </p>
        <button type="button" onClick={retry}>
          retry
        </button>
      </div>
    );
  }
  if (convention === undefined) return <div className="fatal">loading…</div>;
  return convention === 2 ? <V2Shell project={project} /> : <ProjectBoard project={project} />;
}

function DefaultRedirect() {
  const [fatal, setFatal] = useState<string | null>(null);
  useEffect(() => {
    fetchProjects().then(
      (idx) => window.location.replace(`/p/${idx.default}`),
      (err) => setFatal(err instanceof Error ? err.message : String(err)),
    );
  }, []);
  if (fatal) {
    return (
      <div className="fatal">
        <h1>ranger</h1>
        <p>{fatal}</p>
      </div>
    );
  }
  return <div className="fatal">loading…</div>;
}

function ProjectBoard({ project }: { project: string }) {
  const api = useMemo(() => makeApi(project), [project]);
  const [board, setBoard] = useState<Board | null>(null);
  // a board-load failure is recoverable — rendered in the body region
  // under the live selector — where the index tier below is the genuinely
  // fatal, page-replacing state.
  const [boardError, setBoardError] = useState<string | null>(null);
  // the header renders from the project index, independent of board
  // success; only the index itself failing has nothing to select.
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [indexFatal, setIndexFatal] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [dragging, setDragging] = useState<Card | null>(null);
  const [filters, setFilters] = useState<BoardFilters>(emptyFilters);
  // null: no save in flight; a string: the inline name input's content.
  const [savingName, setSavingName] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<Set<string> | null>(null);
  // server truth as of drag start: the optimistic board mutates freely
  // during the drag, and this is what gestures compute against and what a
  // canceled or failed drop restores.
  const [preDrag, setPreDrag] = useState<Board | null>(null);
  // the optimistic board is sacred while the pointer is down: a poll that
  // lands mid-drag is dropped at application time, races included.
  const dragActive = useRef(false);

  // the index rides along with board loads and gesture outcomes — not
  // every optimistic repaint — so the selector's dirty markers and
  // availability stay as fresh as the board without a drag-hover storm.
  // embedded, the host has the project and there is no selector.
  const refreshIndex = useCallback(() => {
    if (embedded()) return;
    fetchProjects().then(
      (idx) => setIndex((prev) => freshest(prev, idx)),
      (err) => setIndexFatal(err instanceof Error ? err.message : String(err)),
    );
  }, []);

  const reload = useCallback(async () => {
    refreshIndex();
    try {
      const fresh = await api.fetchBoard();
      if (dragActive.current) return;
      setBoard((prev) => freshest(prev, fresh));
      setBoardError(null);
    } catch (err) {
      if (dragActive.current) return;
      setBoardError(err instanceof Error ? err.message : String(err));
    }
  }, [api, refreshIndex]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // live reload: the same fresh reads a manual refresh runs, on a quiet
  // clock. silent while Ranger is not shown — coming back is an immediate
  // tick, exactly the moment manual refresh used to serve — and never
  // mid-drag. an unchanged read keeps its identity through freshest, so a
  // quiet tick repaints nothing.
  const tick = useCallback(() => {
    if (!dragActive.current) void reload();
  }, [reload]);
  useLiveClock(tick);

  useEffect(() => {
    if (board?.project && !embedded()) {
      document.title = `${board.project} — ranger`;
    }
  }, [board?.project]);

  // debounced title/body search against a fresh server-side read; the
  // match set is one more composable filter.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchMatches(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setSearchMatches(new Set(await api.search(q)));
      } catch (err) {
        setNotice(err instanceof Error ? err.message : String(err));
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [api, query]);

  // the shared outcome path for gestures resolved at board level:
  // item_conflict and order_conflict mean the view went stale — reload
  // genuinely is the answer. slug_collision and validation belong to the
  // modal that owns the gesture; a fault's message shows verbatim.
  const applyOutcome = useCallback(
    (outcome: Outcome): boolean => {
      switch (outcome.kind) {
        case "ok":
          setBoard(outcome.board);
          setNotice(null);
          refreshIndex();
          return true;
        case "conflict":
          setNotice(conflictNotice(outcome.conflict));
          void reload();
          return false;
        case "invalid":
        case "fault":
          setNotice(outcome.message);
          return false;
      }
    },
    [reload, refreshIndex],
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      if (!board) return;
      dragActive.current = true;
      const source = locate(board, String(event.active.id));
      setDragging(source ? source.lane.cards[source.index] : null);
      setPreDrag(board);
    },
    [board],
  );

  // live re-parenting: crossing into another lane moves the card there in
  // the optimistic board, so the destination's sortable context opens a
  // slot under the pointer.
  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      if (!board || !event.over) return;
      const src = locate(board, String(event.active.id));
      const tgt = locateTarget(board, String(event.over.id));
      if (!src || !tgt || src.lane.state === tgt.lane.state) return;
      setBoard(moveAcross(board, src, tgt));
    },
    [board],
  );

  // a failed drop must not leave the optimistic arrangement lying: restore
  // the pre-drag truth and reload (a partial two-file failure may have
  // landed some of it).
  const finishDrag = useCallback(
    (outcome: Outcome, snapshot: Board) => {
      if (!applyOutcome(outcome) && outcome.kind !== "conflict") {
        setBoard(snapshot);
        void reload();
      }
    },
    [applyOutcome, reload],
  );

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      dragActive.current = false;
      setDragging(null);
      const snapshot = preDrag;
      setPreDrag(null);
      if (!board || !snapshot) return;
      if (!event.over) {
        setBoard(snapshot);
        return;
      }
      const activeId = String(event.active.id);
      const overId = String(event.over.id);

      const origin = locate(snapshot, activeId);
      let working = board;
      let cur = locate(working, activeId);
      if (!origin || !cur) {
        setBoard(snapshot);
        return;
      }

      // a drop can land in a lane the drag never hovered (no re-parent
      // pass); bring the working board up to date first.
      const tgt = locateTarget(working, overId);
      if (tgt && tgt.lane.state !== cur.lane.state) {
        working = moveAcross(working, cur, tgt);
        setBoard(working);
        cur = locate(working, activeId);
        if (!cur) {
          setBoard(snapshot);
          return;
        }
      }

      // placement is anchor-based against the *displayed* lane — under a
      // filter, the card lands directly beside the visible card it was
      // dropped against, and hidden neighbors stay where they are. the
      // gesture itself still computes against the pre-drag server truth.
      const filtering = isFiltering(filters) || searchMatches !== null;
      const displayedBoard = filtering ? filterBoard(working, filters, searchMatches) : working;
      const displayedLane = displayedBoard.lanes.find((l) => l.state === cur.lane.state);
      const anchor = anchorFor(displayedLane?.cards.map((c) => c.filename) ?? [], activeId, overId);

      if (cur.lane.state === origin.lane.state) {
        const filenames = rankedAfterDrop(origin.lane, activeId, anchor);
        if (!filenames) {
          setBoard(snapshot);
          return;
        }
        setBoard(optimisticRanked(working, origin.lane.state, filenames));
        finishDrag(await api.reorder(origin.lane.state as State, filenames, snapshot.orderVersion), snapshot);
        return;
      }

      const destDisk = snapshot.lanes.find((l) => l.state === cur.lane.state);
      const position = destDisk ? positionAfterDrop(destDisk, anchor) : 0;
      // repaint the placement the server will produce before awaiting it —
      // during same-lane hover only dnd-kit transforms move, so without
      // this the release frame shows the card at its lane-entry slot and
      // the lane reshuffles when the response lands.
      setBoard(optimisticPlaced(snapshot, activeId, cur.lane.state, position));
      finishDrag(
        await api.transition(activeId, cur.lane.state as State, origin.lane.cards[origin.index].hash, snapshot.orderVersion, position),
        snapshot,
      );
    },
    [api, board, preDrag, finishDrag, filters, searchMatches],
  );

  const onToggleTag = useCallback((tag: string, exclude: boolean) => {
    setFilters((cur) => toggleTag(cur, tag, exclude));
  }, []);

  const onToggleSubsystem = useCallback((subsystem: string, exclude: boolean) => {
    setFilters((cur) => toggleSubsystem(cur, subsystem, exclude));
  }, []);

  const onToggleMilestone = useCallback((milestone: string, exclude: boolean) => {
    setFilters((cur) => toggleMilestone(cur, milestone, exclude));
  }, []);

  // the search box is also the keyboard for filters with nothing to
  // click: a complete `no:` token leaves the input and becomes filter
  // state, the remaining text stays search.
  const onSearchInput = useCallback((value: string) => {
    const { dims, rest } = recognizeNo(value);
    if (dims.length > 0) {
      setFilters((cur) => dims.reduce(toggleNo, cur));
    }
    setQuery(rest);
  }, []);

  // every saved-filter mutation replaces the set whole under the version
  // guard — the fresh board carries the resulting set back.
  const saveFilterSet = useCallback(
    async (next: SavedFilter[]) => {
      const version = board?.filtersVersion;
      if (version === undefined) return;
      applyOutcome(await api.saveFilters(next, version));
    },
    [api, board, applyOutcome],
  );

  const handleDragCancel = useCallback(() => {
    dragActive.current = false;
    setDragging(null);
    if (preDrag) setBoard(preDrag);
    setPreDrag(null);
  }, [preDrag]);

  // the project index failing is the daemon-level tier — genuinely
  // nothing to select — and keeps the pre-board fatal shape. a board
  // failure renders in the body region under a live header instead, so a
  // broken or unknown project never strands the operator away from the
  // healthy ones.
  if (!embedded() && indexFatal) {
    return (
      <div className="fatal">
        <h1>ranger</h1>
        <p>{indexFatal}</p>
      </div>
    );
  }
  if (!embedded() && !index) {
    return <div className="fatal">loading…</div>;
  }

  // an active filter narrows the board to cards carrying every included
  // tag and the selected milestone, and drops cards carrying anything
  // excluded. drags stay live: placement is anchor-based, so a filtered
  // drop lands beside the visible card it was dropped against.
  const filtering = isFiltering(filters) || searchMatches !== null;
  const shown = board && (filtering ? filterBoard(board, filters, searchMatches) : board);

  return (
    <div className="app">
      <header>
        {!embedded() && (
          <span className="mark" title="ranger">
            <RangerMark />
          </span>
        )}
        {index && <ProjectSelector index={index} current={project} />}
        <input
          className="search-box"
          placeholder="search"
          value={query}
          onChange={(e) => onSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
        />
        <CaptureIcon onClick={() => setCaptureOpen(true)} />
        {board && (board.savedFilters ?? []).length > 0 && (
          <div className="saved-filters">
            <span className="dim">saved:</span>
            {(board.savedFilters ?? []).map((s) => (
              <span
                key={s.name}
                className={isApplied(filters, s) ? "saved-pill tag-click saved-active" : "saved-pill tag-click"}
                title={isApplied(filters, s) ? `${s.name} is applied` : `apply ${s.name}`}
                onClick={() => setFilters(toFilters(s))}
              >
                {s.name}
                <span
                  className="saved-delete"
                  title={`delete ${s.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void saveFilterSet(withoutName(board.savedFilters ?? [], s.name));
                  }}
                >
                  ×
                </span>
              </span>
            ))}
          </div>
        )}
        {filtering && (
          <div className="filter-bar">
            <span className="dim">filtering:</span>
            {filters.milestone && (
              <span
                className="milestone-pill tag-click"
                title={`stop filtering by ${filters.milestone}`}
                onClick={() => onToggleMilestone(filters.milestone!, false)}
              >
                {filters.milestone} ×
              </span>
            )}
            {filters.notMilestone && (
              <span
                className="milestone-pill tag-click"
                title={`stop excluding ${filters.notMilestone}`}
                onClick={() => onToggleMilestone(filters.notMilestone!, true)}
              >
                not {filters.notMilestone} ×
              </span>
            )}
            {filters.noMilestone && (
              <span
                className="no-pill tag-click"
                title="stop filtering by absent milestone"
                onClick={() => setFilters((cur) => toggleNo(cur, "milestone"))}
              >
                no milestone ×
              </span>
            )}
            {filters.subsystems.map((subsystem) => (
              <span
                key={subsystem}
                className="subsystem-pill tag-click"
                style={subsystemColor(subsystem)}
                title={`stop filtering by ${subsystem}`}
                onClick={() => onToggleSubsystem(subsystem, false)}
              >
                {subsystem} ×
              </span>
            ))}
            {filters.notSubsystems.map((subsystem) => (
              <span
                key={subsystem}
                className="subsystem-pill tag-click"
                style={subsystemColor(subsystem)}
                title={`stop excluding ${subsystem}`}
                onClick={() => onToggleSubsystem(subsystem, true)}
              >
                not {subsystem} ×
              </span>
            ))}
            {filters.noSubsystems && (
              <span
                className="no-pill tag-click"
                title="stop filtering by absent subsystems"
                onClick={() => setFilters((cur) => toggleNo(cur, "subsystems"))}
              >
                no subsystems ×
              </span>
            )}
            {filters.tags.map((tag) => (
              <span
                key={tag}
                className="tag-pill tag-click"
                style={labelColor(tag)}
                title={`stop filtering by ${tag}`}
                onClick={() => onToggleTag(tag, false)}
              >
                {tag} ×
              </span>
            ))}
            {filters.notTags.map((tag) => (
              <span
                key={tag}
                className="tag-pill tag-click"
                style={labelColor(tag)}
                title={`stop excluding ${tag}`}
                onClick={() => onToggleTag(tag, true)}
              >
                not {tag} ×
              </span>
            ))}
            {filters.noTags && (
              <span
                className="no-pill tag-click"
                title="stop filtering by absent tags"
                onClick={() => setFilters((cur) => toggleNo(cur, "tags"))}
              >
                no tags ×
              </span>
            )}
            {board?.filtersVersion !== undefined &&
              (savingName === null ? (
                <button onClick={() => setSavingName("")}>save</button>
              ) : (
                <input
                  className="save-name"
                  placeholder="name"
                  autoFocus
                  value={savingName}
                  onChange={(e) => setSavingName(e.target.value)}
                  onBlur={() => setSavingName(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSavingName(null);
                    if (e.key === "Enter" && savingName.trim()) {
                      void saveFilterSet(upsert(board.savedFilters ?? [], toSaved(savingName.trim(), filters)));
                      setSavingName(null);
                    }
                  }}
                />
              ))}
            <button
              onClick={() => {
                setFilters(emptyFilters);
                setSavingName(null);
              }}
            >
              clear
            </button>
          </div>
        )}
      </header>
      {notice && (
        <div className="notice" onClick={() => setNotice(null)}>
          {notice}
        </div>
      )}
      {boardError ? (
        <div className="board-error">
          <p>{boardError}</p>
        </div>
      ) : !shown ? (
        <div className="board-error dim">loading…</div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="board">
            {shown.lanes.map((lane) => (
              <LaneColumn
                key={lane.state}
                lane={lane}
                onOpen={setOpenItem}
                onToggleTag={onToggleTag}
                onToggleSubsystem={onToggleSubsystem}
                onToggleMilestone={onToggleMilestone}
              />
            ))}
          </div>
          <DragOverlay>
            {dragging && (
              <div className={dragging.dirty ? "card card-overlay card-dirty" : "card card-overlay"}>
                <CardBody card={dragging} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {openItem && board && (
        <ItemModal
          api={api}
          filename={openItem}
          orderVersion={board.orderVersion}
          boardHash={hashOf(board, openItem)}
          onOutcome={applyOutcome}
          onRename={(filename) => setOpenItem(filename)}
          onClose={() => setOpenItem(null)}
        />
      )}
      {captureOpen && <CaptureModal capture={api.capture} onOutcome={applyOutcome} onClose={() => setCaptureOpen(false)} />}
    </div>
  );
}

function conflictNotice(conflict: Conflict): string {
  if (conflict.reason === "item_conflict" || conflict.reason === "order_conflict" || conflict.reason === "filters_conflict") {
    return `changed on disk — reloaded (${conflict.message})`;
  }
  return conflict.message;
}

type Located = { lane: Board["lanes"][number]; index: number };

// hashOf is the open modal's change signal: the fresh board's hash for
// the item, undefined when the board no longer carries the card.
function hashOf(board: Board, filename: string): string | undefined {
  const found = locate(board, filename);
  return found ? found.lane.cards[found.index].hash : undefined;
}

function locate(board: Board, filename: string): Located | null {
  for (const lane of board.lanes) {
    const index = lane.cards.findIndex((c) => c.filename === filename);
    if (index >= 0) return { lane, index };
  }
  return null;
}

// a drop target is either a card (its display index) or a lane container
// (the end of the lane).
function locateTarget(board: Board, overId: string): Located | null {
  if (overId.startsWith("lane:")) {
    const state = overId.slice("lane:".length);
    const lane = board.lanes.find((l) => l.state === state);
    return lane ? { lane, index: lane.cards.length } : null;
  }
  return locate(board, overId);
}

function cloneLanes(board: Board): Board {
  return { ...board, lanes: board.lanes.map((l) => ({ ...l, cards: [...l.cards] })) };
}

// moveAcross relocates a card between lanes in the optimistic board,
// keeping each lane's ranked boundary plausible for preview.
function moveAcross(board: Board, src: Located, tgt: Located): Board {
  const next = cloneLanes(board);
  const from = next.lanes.find((l) => l.state === src.lane.state);
  const to = next.lanes.find((l) => l.state === tgt.lane.state);
  if (!from || !to) return board;
  const [card] = from.cards.splice(src.index, 1);
  if (!card) return board;
  if (src.index < from.rankedCount) from.rankedCount--;
  const at = Math.min(tgt.index, to.cards.length);
  to.cards.splice(at, 0, card);
  if (at <= to.rankedCount) to.rankedCount++;
  return next;
}

// optimisticPlaced is the cross-lane sibling of optimisticRanked: the moved
// card leaves its origin lane and enters the destination's ranked prefix at
// position, computed from the pre-drag server truth the gesture was sent
// against.
function optimisticPlaced(snapshot: Board, activeId: string, destState: string, position: number): Board {
  const next = cloneLanes(snapshot);
  const src = locate(next, activeId);
  const to = next.lanes.find((l) => l.state === destState);
  if (!src || !to || src.lane.state === destState) return snapshot;
  const [card] = src.lane.cards.splice(src.index, 1);
  if (!card) return snapshot;
  if (src.index < src.lane.rankedCount) src.lane.rankedCount--;
  to.cards.splice(Math.min(position, to.rankedCount), 0, card);
  to.rankedCount++;
  return next;
}

// optimisticRanked repaints one lane as the ranked prefix we just asked the
// server for, with the remaining cards trailing in display order.
function optimisticRanked(board: Board, laneState: string, filenames: string[]): Board {
  const next = cloneLanes(board);
  const lane = next.lanes.find((l) => l.state === laneState);
  if (!lane) return board;
  const byName = new Map(lane.cards.map((c) => [c.filename, c]));
  const ranked: Card[] = [];
  for (const f of filenames) {
    const card = byName.get(f);
    if (card) ranked.push(card);
  }
  const rest = lane.cards.filter((c) => !filenames.includes(c.filename));
  lane.cards = [...ranked, ...rest];
  lane.rankedCount = ranked.length;
  return next;
}
