import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { V2Item, V2Link, V2Project, V2Stage } from "./api";
import { useLiveClock } from "./clock";
import { DeleteIcon, EditIcon } from "./icons";
import { baselineOf, type Baseline } from "./editor";
import { bodyOf } from "./ItemModal";
import { labelColor, sortedTags, subsystemColor } from "./labels";
import { freshest } from "./live";
import { makeFutureUrl, stageAnchor } from "./markdown";
import { followLink, itemReturnUrl, navigate } from "./nav";
import { itemPath, routePath } from "./route";
import {
  deleteWarning,
  flagText,
  inverseText,
  itemOf,
  itemTextPaths,
  needLines,
  needText,
  progressText,
  relationText,
  stageRows,
  verdictText,
  type StageRow,
} from "./v2";
import { RawEditor, rawDraftOf, StructuredEditor, type RawDraft } from "./V2Editor";
import { ItemLink, Marks, Target, ViewToggles } from "./V2Surfaces";
import type { V2Actions } from "./V2Shell";
import { addressOf, find, here, server } from "./where";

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

// ItemPage is one item: the prompt and its supporting sections, the
// fields, links out and in, the design, the plan with each stage's facts
// and text, the files, and the flags. it re-reads the detail and every
// file's text on each tick of the clock, because a stage or plan can
// change while index.md does not. its gestures are the view control, the
// pencil's structured editor and its raw mode, and delete. an open editor
// or delete confirm holds the re-read off, as v1's modal does, so the
// operator's own input is never stomped; the hash guard owns any conflict
// at save. while a draft is open a failed read shows beside it rather than
// in place of it, and the shell is told so it does the same.
export function ItemPage({ actions, slug, data }: { actions: V2Actions; slug: string; data: V2Project }) {
  const api = actions.api;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "view" });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const editing = mode.kind !== "view";
  const held = useRef(false);
  held.current = editing || confirmingDelete;

  const holdDraft = actions.holdDraft;
  useEffect(() => {
    holdDraft(editing);
    return () => holdDraft(false);
  }, [editing, holdDraft]);

  const load = useCallback(async () => {
    try {
      const item = await api.fetchItem(slug);
      const paths = itemTextPaths(item);
      const texts = await Promise.all(paths.map((p) => api.fetchText(slug, p).catch(() => null)));
      setLoaded((prev) => freshest(prev, { item, texts: Object.fromEntries(paths.map((p, i) => [p, texts[i]])) }));
      setError(null);
    } catch (err) {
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

  // a link that opened this page at a section scrolls there once the
  // page's text is in.
  const ready = loaded !== null;
  useEffect(() => {
    const hash = here()?.hash;
    if (!ready || !hash) return;
    find(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [ready]);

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
  const page = itemPath(project, slug);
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
    const outcome = await api.deleteItem(slug, item.hash, data.roadmap.version ?? "", data.queue.version ?? "");
    if (actions.apply(outcome) && active.current) {
      navigate(itemReturnUrl(project) ?? routePath({ project, surface: "roadmap" }));
    }
  };

  return (
    <div className="v2-body">
      <div className="item-page">
        <div className="item-head">
          <div className="item-title-row">
            <h2>{summary.title || slug}</h2>
            {!editing && (
              <div className="head-actions">
                <DeleteIcon onClick={() => setConfirmingDelete(true)} />
                <EditIcon label="edit" onClick={openEditor} />
              </div>
            )}
          </div>
          <Marks item={summary} />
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
            {summary.needs.length > 0 && (
              <section className="needs-block">
                <h3>needs you</h3>
                <ul>
                  {needLines(summary.needs).map((line, i) => (
                    <li key={i}>
                      {line.stage && (
                        <>
                          <a className="meta-mono" href={addressOf(`${page}#${stageAnchor(line.stage)}`)} onClick={followLink}>
                            {line.stage}
                          </a>
                          :{" "}
                        </>
                      )}
                      {line.text}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <FileText text={item.content} project={project} page={page} dir={`${slug}/`} isItem={isItem} prompt />

            <div className="meta-block">
              <Field label="state">{summary.state}</Field>
              {summary.since && <Field label="since">{summary.since}</Field>}
              {summary.created && <Field label="created">{summary.created}</Field>}
              {summary.kind && (
                <Field label="kind">
                  <span className="tag-pill" style={labelColor(summary.kind)}>
                    {summary.kind}
                  </span>
                </Field>
              )}
              {summary.tags.length > 0 && (
                <Field label="tags">
                  {sortedTags(summary.tags).map((tag) => (
                    <span key={tag} className="tag-pill" style={labelColor(tag)}>
                      {tag}
                    </span>
                  ))}
                </Field>
              )}
              {summary.includes.length > 0 && <TargetsField label="includes" targets={summary.includes} data={data} />}
              {summary.requires.length > 0 && <TargetsField label="requires" targets={summary.requires} data={data} />}
              {summary.blockedOn.length > 0 && <TargetsField label="blocked on" targets={summary.blockedOn} data={data} />}
              {(item.subsystems ?? []).length > 0 && (
                <Field label="subsystems">
                  {sortedTags(item.subsystems).map((s) => (
                    <span key={s} className="subsystem-pill" style={subsystemColor(s)}>
                      {s}
                    </span>
                  ))}
                </Field>
              )}
              {item.milestone && (
                <Field label="milestone" mono>
                  {item.milestone}
                </Field>
              )}
              {item.source && (
                <Field label="source" mono>
                  {item.source}
                </Field>
              )}
              <Field label="views">
                {summary.state === "inbox" ? (
                  <span className="dim">the inbox shows it in both views</span>
                ) : (
                  <ViewToggles slug={slug} item={summary} data={data} actions={actions} />
                )}
              </Field>
              <Field label="directory" mono>
                {slug}
              </Field>
            </div>
            {(item.log ?? []).length > 0 && (
              <div className="item-log">
                {(item.log ?? []).map((entry, i) => (
                  <div key={i} className="log-line">
                    {entry.stamp} — {entry.note}
                  </div>
                ))}
              </div>
            )}

            {(item.linksOut.length > 0 || item.linksIn.length > 0) && (
              <section className="v2-section" id="links">
                <h3>links</h3>
                <div className="link-list">
                  {item.linksOut.map((l, i) => (
                    <LinkOut key={`out-${i}`} link={l} data={data} />
                  ))}
                  {item.linksIn.map((l, i) => (
                    <div key={`in-${i}`} className="link-row">
                      <span className="relation-label">{inverseText(l.relation)}</span>
                      <ItemLink project={project} slug={l.from} data={data} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {item.hasDesign && (
              <section className="v2-section" id="design">
                <h3>design</h3>
                <FileText text={texts["design.md"]} project={project} page={page} dir={`${slug}/`} isItem={isItem} />
              </section>
            )}

            {(item.plan || item.planError || Object.keys(item.stages).length > 0) && (
              <section className="v2-section" id="plan">
                <h3>plan</h3>
                <div className="stage-facts">
                  {summary.progress && <span>{progressText(summary.progress)}</span>}
                  {item.plan?.mercurius && <span className="meta-mono">mercurius: {item.plan.mercurius}</span>}
                  {verdictText(summary.progress) && summary.progress?.verdict?.broker === "terminus" && (
                    <span className="meta-mono">{verdictText(summary.progress)}</span>
                  )}
                  {item.planError && <span className="flag flag-unreadable-plan">{item.planError}</span>}
                </div>
                {!item.plan && !item.planError && <p className="dim">no plan.md.</p>}
                <FileText text={texts["plan.md"]} project={project} page={page} dir={`${slug}/`} isItem={isItem} />
                {stageRows(item).map((row) => (
                  <StageSection
                    key={row.name}
                    row={row}
                    total={item.plan?.stages.length ?? 0}
                    planKnown={!item.planError}
                    text={texts[`stages/${row.name}.md`]}
                    project={project}
                    slug={slug}
                    isItem={isItem}
                    needs={summary.needs.filter((n) => n.stage === row.name && !n.acceptance).map(needText)}
                  />
                ))}
              </section>
            )}

            {item.files.length > 0 && (
              <section className="v2-section">
                <h3>files</h3>
                <ul className="file-list">
                  {item.files.map((f) => (
                    <li key={f}>
                      <a href={`${server}future/${project}/${[slug, ...f.split("/")].map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer">
                        {f}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {summary.flags.length > 0 && (
              <section className="v2-section">
                <h3>flags</h3>
                <div className="link-list">
                  {summary.flags.map((f, i) => (
                    <div key={i} className="link-row">
                      <span className={`flag flag-${f.kind}`}>{f.kind}</span>
                      <span>{flagText(f)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StageSection({
  row,
  total,
  planKnown,
  text,
  project,
  slug,
  isItem,
  needs,
}: {
  row: StageRow;
  total: number;
  planKnown: boolean;
  text: string | null | undefined;
  project: string;
  slug: string;
  isItem: (name: string) => boolean;
  needs: string[];
}) {
  const stage: V2Stage | undefined = row.stage;
  // with an unreadable plan a stage's membership is unknown, so it gets
  // no label rather than "not in the plan".
  const heading = row.number ? `stage ${row.number} of ${total}` : planKnown ? "not in the plan" : "";
  return (
    <div className="stage" id={stageAnchor(row.name)}>
      <h4>
        {heading} <span className="meta-mono">{row.name}</span>
        {stage?.title && <span className="stage-title"> {stage.title}</span>}
      </h4>
      <div className="stage-facts">
        {!stage ? (
          <span className="flag flag-missing-stage">no file</span>
        ) : (
          <>
            {stage.status && <span>{stage.status}</span>}
            {stage.terminus && <span className="meta-mono">terminus: {stage.terminus}</span>}
            {stage.accepted ? <span>accepted {stage.accepted}</span> : stage.status === "built" && <span className="mark-needs">waiting for acceptance</span>}
            {stage.error && <span className="flag flag-unreadable-stage">{stage.error}</span>}
          </>
        )}
      </div>
      {needs.length > 0 && (
        <div className="stage-needs">
          {needs.map((n, i) => (
            <div key={i} className="need-line">
              <span className="relation-label">needs</span> {n}
            </div>
          ))}
        </div>
      )}
      {stage && <FileText text={text} project={project} page={itemPath(project, slug)} dir={`${slug}/stages/`} isItem={isItem} />}
    </div>
  );
}

// LinkOut renders from the link's own structure: a project-qualified
// target is shown as written, and a local one, colon or not, is an item.
function LinkOut({ link, data }: { link: V2Link; data: V2Project }) {
  const missing = !link.project && itemOf(data.items, link.slug) === undefined;
  return (
    <div className="link-row">
      <span className="relation-label">{relationText(link.relation)}</span>
      {link.project ? (
        <span className="meta-mono">
          {link.project}:{link.slug}
        </span>
      ) : (
        <ItemLink project={data.project} slug={link.slug} data={data} />
      )}
      {missing && <span className="flag flag-missing-link">not there</span>}
    </div>
  );
}

function Field({ label, mono, children }: { label: string; mono?: boolean; children: React.ReactNode }) {
  return (
    <>
      <div className="meta-label">{label}</div>
      <div className={mono ? "meta-value meta-mono" : "meta-value"}>{children}</div>
    </>
  );
}

function TargetsField({ label, targets, data }: { label: string; targets: string[]; data: V2Project }) {
  return (
    <Field label={label}>
      {targets.map((t) => (
        <Target key={t} target={t} data={data} />
      ))}
    </Field>
  );
}

// an in-app link navigates in place, a fragment-only one within the
// page; anything else is an ordinary anchor.
function anchorsOn(page: string): Components {
  return {
    a: ({ node: _, href, children, ...rest }) => {
      const route = href?.startsWith("#") ? page + href : href;
      return route?.startsWith("/p/") ? (
        <a href={addressOf(route)} onClick={followLink} {...rest}>
          {children}
        </a>
      ) : (
        <a href={href} {...rest}>
          {children}
        </a>
      );
    },
  };
}

// FileText renders one file's body as markdown, its relative urls
// resolved from the file's own directory. the prompt keeps v1's two
// tiers; the other files render at one size.
function FileText({
  text,
  project,
  page,
  dir,
  isItem,
  prompt,
}: {
  text: string | null | undefined;
  project: string;
  page: string;
  dir: string;
  isItem: (name: string) => boolean;
  prompt?: boolean;
}) {
  const anchors = useMemo(() => anchorsOn(page), [page]);
  if (text === undefined) return null;
  if (text === null) return <p className="dim">this file could not be read.</p>;
  const body = bodyOf(text);
  if (!body.trim()) return <p className="dim">no body.</p>;
  return (
    <div className={prompt ? "item-body" : "item-body file-text"}>
      <Markdown remarkPlugins={[remarkGfm]} urlTransform={makeFutureUrl(project, dir, isItem)} components={anchors}>
        {body}
      </Markdown>
    </div>
  );
}
