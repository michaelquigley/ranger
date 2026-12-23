import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { V2Item, V2Outcome, V2Project } from "./api";
import { useLiveClock } from "./clock";
import { DeleteIcon, EditIcon } from "./icons";
import { baselineOf, type Baseline } from "./editor";
import { bodyOf } from "./ItemModal";
import { sortedTags, subsystemColor } from "./labels";
import { freshest } from "./live";
import { makeFutureUrl } from "./markdown";
import { followLink, itemReturnUrl, navigate, plainClick } from "./nav";
import { docPath, routePath, type Doc } from "./route";
import { checklistText, deleteWarning, docFile, gitMarks, itemOf, itemTextPaths, needText, stageFact, stageRows, type StageRow } from "./v2";
import { RawEditor, rawDraftOf, StructuredEditor, type RawDraft } from "./V2Editor";
import { Chips, Flags, ItemLink, Progress, Requests } from "./V2Surfaces";
import type { V2Actions } from "./V2Shell";
import { addressOf, find, server } from "./where";

type Loaded = {
  item: V2Item;
  // the text of each file the page shows beside index.md, by path from
  // the item's directory; null when the route had nothing to serve.
  texts: Record<string, string | null>;
};

// Mode is what sits below the title: the page, the structured form with
// the detail response it opened from, or raw mode with its own text and
// hash. an open draft owns its baseline; later reads never move it.
type Mode = { kind: "view" } | { kind: "form"; item: V2Item; base: Baseline } | { kind: "raw"; raw: RawDraft };

// ItemPage is one item: its title, tags, lane and progress, with the rest of
// its fields under details, then one of its documents. the overview is
// index.md with what the item asks, its links and its other files. the design
// has a tab of its own, and so has the plan with every stage. doc, from the
// address, says which, so it holds across reads and Back walks through them.
//
// the page re-reads the detail and every file's text on each tick of the
// clock, because a stage or plan can change while index.md does not. its
// gestures are a click on one of the prompt's tasks, the pencil's structured
// editor and its raw mode, and delete. an open editor or delete confirm
// holds the re-read off, as v1's modal does, so the operator's own input is
// never stomped; the hash guard owns any conflict at save. while a draft is
// open a failed read shows beside it rather than in place of it, and the shell
// is told so it does the same.
export function ItemPage({ actions, slug, data, doc }: { actions: V2Actions; slug: string; data: V2Project; doc: Doc }) {
  const api = actions.api;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "view" });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [details, setDetails] = useState(false);
  const editing = mode.kind !== "view";
  const held = useRef(false);
  held.current = editing || confirmingDelete;

  const holdDraft = actions.holdDraft;
  useEffect(() => {
    holdDraft(editing);
    return () => holdDraft(false);
  }, [editing, holdDraft]);

  // a read that answers after one sent later is dropped, so the page never
  // steps back to before a click.
  const reads = useRef({ sent: 0, landed: 0 });
  const load = useCallback(async () => {
    const turn = ++reads.current.sent;
    const late = () => turn < reads.current.landed;
    try {
      const item = await api.fetchItem(slug);
      const paths = itemTextPaths(item);
      const texts = await Promise.all(paths.map((p) => api.fetchText(slug, p).catch(() => null)));
      if (late()) return;
      reads.current.landed = turn;
      setLoaded((prev) => freshest(prev, { item, texts: Object.fromEntries(paths.map((p, i) => [p, texts[i]])) }));
      setError(null);
    } catch (err) {
      if (late()) return;
      reads.current.landed = turn;
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [api, slug]);

  // A write can finish after the operator has left for another item.
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; };
  }, [load]);
  const tick = useCallback(() => {
    if (!held.current) void load();
  }, [load]);
  useLiveClock(tick);

  // a link followed from far down one document opens the next at its top.
  const file = docFile(doc);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest" });
  }, [file]);

  // one click at a time, against the revision on the page. whatever the
  // answer the page is read again, and the click is never sent twice.
  const tasking = useRef(false);
  const setTask = async (item: V2Item, line: number, checked: boolean) => {
    if (tasking.current) return;
    tasking.current = true;
    let outcome: V2Outcome;
    try {
      outcome = await api.setTask(slug, line, checked, item.hash);
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      outcome = { kind: "fault", message: `no answer to the click (${why}), so whether the task changed is not known; check before clicking it again` };
    }
    actions.apply(outcome);
    await load();
    tasking.current = false;
  };

  if (error && !editing) {
    return (
      <div className="board-error">
        <p>{error}</p>
      </div>
    );
  }
  if (!loaded) return <div className="board-error dim">loading…</div>;

  const { item, texts } = loaded;
  const summary = item.summary;
  const project = data.project;
  const isItem = (name: string) => itemOf(data.items, name) !== undefined;

  // closeEditor returns to the page and reads it fresh.
  const closeEditor = () => {
    setMode({ kind: "view" });
    void load();
  };

  const finishSave = () => {
    if (!active.current) return;
    const returnTo = itemReturnUrl(project);
    if (returnTo) navigate(returnTo);
    else closeEditor();
  };

  // the pencil opens the form on the loaded detail, or raw mode on the same
  // response when its frontmatter cannot be read as a mapping.
  const openEditor = () => {
    if (item.document) setMode({ kind: "raw", raw: rawDraftOf(item) });
    else setMode({ kind: "form", item, base: baselineOf(item) });
  };

  const doDelete = async () => {
    setConfirmingDelete(false);
    const outcome = await api.deleteItem(slug, item.hash, data.order.version ?? "");
    if (actions.apply(outcome) && active.current) {
      navigate(itemReturnUrl(project) ?? routePath({ project, surface: "roadmap" }));
    }
  };

  const showing = shownDoc(item, doc);
  const tabs = tabsOf(item, showing);
  const text = (of: Doc, words: string | null | undefined) => (
    <FileText text={words} project={project} slug={slug} doc={of} isItem={isItem} />
  );

  return (
    <div className="v2-body">
      <div className="item-page">
        <div className="item-head">
          <div className="item-title-row">
            {mode.kind !== "form" && <h2>{summary.title || slug}</h2>}
            {!editing && (
              <div className="head-actions">
                <DeleteIcon onClick={() => setConfirmingDelete(true)} />
                <EditIcon label="edit" onClick={openEditor} />
              </div>
            )}
          </div>
          {!editing && (
            <div className="item-facts">
              <Chips item={summary} />
              <span>
                <b>{summary.state}</b>
                {summary.since && ` since ${summary.since}`}
              </span>
              <Progress item={summary} slug={slug} project={project} />
              {checklistText(summary) && <span>{checklistText(summary)}</span>}
              <button className="text-button" aria-expanded={details} onClick={() => setDetails(!details)}>
                details
              </button>
            </div>
          )}
          {!editing && details && <Details item={item} slug={slug} />}
          {!editing && <Flags flags={summary.flags} />}
        </div>

        {confirmingDelete && (
          <p className="delete-confirm">
            {deleteWarning(slug, item.files.length + 1, summary.git)}
            <button className="delete-button" onClick={() => void doDelete()}>
              delete
            </button>
            <button onClick={() => setConfirmingDelete(false)}>cancel</button>
          </p>
        )}

        {editing && error && <p className="local-notice">{error}</p>}
        {mode.kind === "form" ? (
          <StructuredEditor
            slug={slug}
            item={mode.item}
            base={mode.base}
            actions={actions}
            onSaved={finishSave}
            onCancel={() => setMode({ kind: "view" })}
            onOpenRaw={(raw) => setMode({ kind: "raw", raw })}
            onClosedWithError={(message) => {
              setMode({ kind: "view" });
              setError(message);
            }}
          />
        ) : mode.kind === "raw" ? (
          <RawEditor slug={slug} raw={mode.raw} actions={actions} onSaved={finishSave} onCancel={closeEditor} />
        ) : (
          <>
            {tabs.length > 1 && (
              <div className="item-tabs" ref={top}>
                <nav className="surface-nav">
                  {tabs.map((tab) => (
                    <DocLink key={tab} project={project} slug={slug} doc={{ tab }} current={tab === showing.tab} className="surface-link">
                      {tab}
                    </DocLink>
                  ))}
                </nav>
                {docFile(showing) && item.files.includes(docFile(showing)!) && <FileLink project={project} slug={slug} path={docFile(showing)!} />}
              </div>
            )}
            {showing.tab === "overview" ? (
              <>
                {summary.needs.length > 0 && (
                  <section className="needs-block">
                    <h3>needs you</h3>
                    <Requests needs={summary.needs} project={project} />
                  </section>
                )}
                <TaskClicks.Provider value={{ item, set: (line, checked) => void setTask(item, line, checked) }}>
                  {text(showing, item.content)}
                </TaskClicks.Provider>
                <Links item={item} data={data} />
                <OtherFiles item={item} project={project} slug={slug} />
              </>
            ) : showing.tab === "design" ? (
              text(showing, item.hasDesign ? texts["design.md"] : null)
            ) : (
              <>
                <StageList item={item} project={project} slug={slug} showing={showing} />
                {showing.stage === undefined ? (
                  <>
                    {item.planError && <p className="flag flag-unreadable-plan">{item.planError}</p>}
                    {text(showing, texts["plan.md"] ?? null)}
                  </>
                ) : (
                  <>
                    <StageHead item={item} name={showing.stage} />
                    {text(showing, texts[docFile(showing)!] ?? null)}
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const hasPlanFile = (item: V2Item) => item.plan !== undefined || item.planError !== undefined;

// shownDoc is the document an address opens. a plan tab with no plan.md opens
// on its first stage.
function shownDoc(item: V2Item, doc: Doc): Doc {
  const first = stageRows(item)[0];
  return doc.tab === "plan" && doc.stage === undefined && !hasPlanFile(item) && first ? { ...doc, stage: first.name } : doc;
}

// tabsOf lists the documents there are, and the one asked for even when it is
// not there.
function tabsOf(item: V2Item, showing: Doc): Doc["tab"][] {
  const design = item.hasDesign || showing.tab === "design";
  const plan = hasPlanFile(item) || Object.keys(item.stages).length > 0 || showing.tab === "plan";
  return ["overview", ...(design ? (["design"] as const) : []), ...(plan ? (["plan"] as const) : [])];
}

type DocLinkProps = { project: string; slug: string; doc: Doc; current: boolean; className: string; children: ReactNode };

function DocLink({ project, slug, doc, current, className, children }: DocLinkProps) {
  return (
    <a
      className={current ? `${className} surface-current` : className}
      aria-current={current ? "page" : undefined}
      href={addressOf(docPath(project, slug, doc))}
      onClick={followLink}
    >
      {children}
    </a>
  );
}

// FileLink opens a file under the item's directory as it is on disk.
function FileLink({ project, slug, path }: { project: string; slug: string; path: string }) {
  const url = [slug, ...path.split("/")].map(encodeURIComponent).join("/");
  return (
    <a className="meta-mono file-link" href={`${server}future/${project}/${url}`} target="_blank" rel="noreferrer">
      {path}
    </a>
  );
}

// Details is what the page doesn't lead with: the item's other fields, its
// directory, what git says of it, and its log.
function Details({ item, slug }: { item: V2Item; slug: string }) {
  const { summary } = item;
  const git = gitMarks(summary.git);
  return (
    <div className="meta-block">
      {summary.created && <Field label="created">{summary.created}</Field>}
      {item.vocabulary.slots.map(({ name, many }) => {
        const values = (itemOf(item.summary.slots, name) ?? []).filter((value) => value.trim());
        if (values.length === 0) return null;
        return (
          <Field key={name} label={name} mono={!many}>
            {many
              ? sortedTags(values).map((value) => (
                  <span key={value} className="subsystem-pill" style={subsystemColor(value)}>
                    {value}
                  </span>
                ))
              : values}
          </Field>
        );
      })}
      <Field label="directory" mono>
        {slug}
      </Field>
      {git.length > 0 && (
        <Field label="git">
          <span className="git-mark">{git.join(" · ")}</span>
        </Field>
      )}
      {(item.log ?? []).length > 0 && (
        <Field label="log">
          <div>
            {(item.log ?? []).map((entry, i) => (
              <div key={i}>
                {entry.stamp} — {entry.note}
              </div>
            ))}
          </div>
        </Field>
      )}
    </div>
  );
}

function Field({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <>
      <div className="meta-label">{label}</div>
      <div className={mono ? "meta-value meta-mono" : "meta-value"}>{children}</div>
    </>
  );
}

// Links lists the items the body links to and the ones that link here, each
// with the lane it is in.
function Links({ item, data }: { item: V2Item; data: V2Project }) {
  const rows = [
    { label: "links to", slugs: item.linksOut },
    { label: "linked from", slugs: item.linksIn },
  ].filter((row) => row.slugs.length > 0);
  if (rows.length === 0) return null;
  return (
    <section className="v2-section link-list">
      {rows.map(({ label, slugs }) => (
        <div key={label} className="link-row">
          <span className="relation-label">{label}</span>
          {slugs.map((slug) => (
            <span key={slug}>
              <ItemLink project={data.project} slug={slug} data={data} />{" "}
              <span className="dim">{itemOf(data.items, slug)?.state ?? "not there"}</span>
            </span>
          ))}
        </div>
      ))}
    </section>
  );
}

// OtherFiles lists the files no tab shows.
function OtherFiles({ item, project, slug }: { item: V2Item; project: string; slug: string }) {
  const shown = itemTextPaths(item);
  const files = item.files.filter((path) => !shown.includes(path));
  if (files.length === 0) return null;
  return (
    <section className="v2-section">
      <h3>files</h3>
      <ul className="file-list">
        {files.map((path) => (
          <li key={path}>
            <FileLink project={project} slug={slug} path={path} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// StageList is the plan's documents in order, the shared plan first, each with
// what its file records.
function StageList({ item, project, slug, showing }: { item: V2Item; project: string; slug: string; showing: Doc }) {
  // with an unreadable plan a stage's membership is unknown, so it gets
  // no label rather than "not in the plan".
  const fact = (row: StageRow) => (row.number || item.planError ? "" : "not in the plan · ") + stageFact(row);
  return (
    <nav className="stage-list">
      {hasPlanFile(item) && (
        <DocLink project={project} slug={slug} doc={{ tab: "plan" }} current={showing.stage === undefined} className="stage-row">
          <span className="stage-number">≡</span>
          <span className="stage-title">shared plan</span>
          <span>{item.planError ? "cannot be read" : item.plan?.mercurius && `mercurius: ${item.plan.mercurius}`}</span>
        </DocLink>
      )}
      {stageRows(item).map((row) => (
        <DocLink
          key={row.name}
          project={project}
          slug={slug}
          doc={{ tab: "plan", stage: row.name }}
          current={showing.stage === row.name}
          className={row.stage?.status === "built" && !row.stage.accepted ? "stage-row stage-waiting" : "stage-row"}
        >
          <span className="stage-number">{row.number}</span>
          <span className="stage-title">{row.stage?.title || row.name}</span>
          <span>{fact(row)}</span>
        </DocLink>
      ))}
    </nav>
  );
}

// StageHead is what a stage's file says about it, above its text: the verdict
// and the acceptance apart, and what it asks.
function StageHead({ item, name }: { item: V2Item; name: string }) {
  const stage = itemOf(item.stages, name);
  if (!stage) return null;
  const facts = [stage.status, stage.accepted && `accepted ${stage.accepted}`].filter(Boolean).join(" · ");
  const asked = item.summary.needs.filter((n) => n.stage === name);
  return (
    <div className="stage-head">
      <h3>{stage.title || name}</h3>
      <div className="stage-facts">
        {stage.terminus && <span className="verdict">terminus: {stage.terminus}</span>}
        {facts && <span>{facts}</span>}
        {stage.error && <span className="flag flag-unreadable-stage">{stage.error}</span>}
      </div>
      {asked.length > 0 && (
        <section className="needs-block">
          <h3>needs you</h3>
          {asked.map((n, i) => (
            <div key={i} className="need-line">
              {needText(n)}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

// TaskClicks reaches the prompt's checkboxes from inside the rendered
// Markdown, and TaskLine tells each one the line of index.md it is on.
const TaskClicks = createContext<{ item: V2Item; set: (line: number, checked: boolean) => void } | null>(null);
const TaskLine = createContext(0);

// taskBox is a rendered checkbox. one the item read lists as a task can be
// pressed, and any other is a picture of one.
const taskBox: Components["input"] = ({ node: _, ...rest }) => {
  const clicks = useContext(TaskClicks);
  const line = useContext(TaskLine);
  const task = clicks?.item.tasks.find((t) => t.line === line);
  if (!clicks || !task) return <input {...rest} />;
  return <input type="checkbox" aria-label="done" checked={task.checked} onChange={() => clicks.set(line, !task.checked)} />;
};

// taskItem places a list item by the newlines above it in index.md, which is
// how the server counts lines. the body Markdown is given ends the file.
const taskItem: Components["li"] = function TaskItem({ node, ...rest }) {
  const clicks = useContext(TaskClicks);
  const at = node?.position?.start.offset;
  if (!clicks || at === undefined) return <li {...rest} />;
  const { content } = clicks.item;
  const above = content.slice(0, content.length - bodyOf(content).length + at);
  return (
    <TaskLine.Provider value={above.split("\n").length}>
      <li {...rest} />
    </TaskLine.Provider>
  );
};

// anchorsOn renders the links in one document. a link to a place in the same
// document, such as a footnote, scrolls to it if it has an id, which a heading
// does not, and leaves the address on the document. another in-app link navigates in place, and anything else is an ordinary anchor.
function anchorsOn(self: string): Components["a"] {
  return ({ node: _, href, children, ...rest }) => {
    if (href?.startsWith("#")) {
      const scroll = (e: React.MouseEvent) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        find(decodeURIComponent(href.slice(1)))?.scrollIntoView();
      };
      return (
        <a {...rest} href={addressOf(self)} onClick={scroll}>
          {children}
        </a>
      );
    }
    return href?.startsWith("/p/") ? (
      <a {...rest} href={addressOf(href)} onClick={followLink}>
        {children}
      </a>
    ) : (
      <a {...rest} href={href}>
        {children}
      </a>
    );
  };
}

// FileText renders one document's body as markdown, its relative urls
// resolved from the file's own directory. the prompt keeps v1's two
// tiers; the other files render at one size.
function FileText({
  text,
  project,
  slug,
  doc,
  isItem,
}: {
  text: string | null | undefined;
  project: string;
  slug: string;
  doc: Doc;
  isItem: (name: string) => boolean;
}) {
  const self = docPath(project, slug, doc);
  const components = useMemo(() => ({ a: anchorsOn(self), li: taskItem, input: taskBox }), [self]);
  if (text === undefined) return null;
  if (text === null) return <p className="dim">{docFile(doc)} could not be read.</p>;
  const body = bodyOf(text);
  if (!body.trim()) return <p className="dim">no body.</p>;
  const dir = doc.stage === undefined ? `${slug}/` : `${slug}/stages/`;
  return (
    <div className={doc.tab === "overview" ? "item-body" : "item-body file-text"}>
      <Markdown remarkPlugins={[remarkGfm]} urlTransform={makeFutureUrl(project, dir, isItem)} components={components}>
        {body}
      </Markdown>
    </div>
  );
}
