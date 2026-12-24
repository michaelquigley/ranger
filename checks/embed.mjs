// browser check: Ranger's embedded module in a small test host.
//
//   make checks                 builds the frontend, then runs this
//   node checks/embed.mjs       with ui/dist already built
//
// it builds a scratch binary from this tree (go build, never go install),
// makes eleven disposable git checkouts, alpha (v1, the server's default),
// bravo, echo, foxtrot, golf, hotel, india, juliet, kilo and lima (v2)
// and charlie (v1), and runs `ranger serve --config` over them
// with the config in scratch. a small Node server plays mega: it serves
// checks/host.html and maps /ranger/{id}/ onto Ranger, giving each project
// its own module URL. it passes only the embedded build, that project's
// API requests carrying the header the host's fetch adds, and that
// project's files; anything else is refused and counted as a violation.
//
// the steps: serve from the command line first (flag exclusivity,
// discovery from --project, port precedence and config reload), then
// standalone, then bravo's v2 shell and charlie's v1 board mounted in the
// host (filters, Back, a link in a new tab, saves, conflicts, an unfinished edit hidden and shown again, polling while
// hidden, palette and isolation, unmount and remount), then bravo's
// drags with their answers lost, then charlie's failed convention read,
// then echo's shared order dragged in standalone Ranger, whole and filtered,
// then foxtrot's filters against the command line's, then juliet's items read
// and acted on, then kilo's layouts and Queue picks, lima's batch metadata
// edits and finally standalone again. lines marked OBSERVED are measurements, not pass/fail steps, and
// shots/ in the scratch directory holds screenshots of the embedded views
// for a look by eye.
//
// RANGER_CHECK_PORT (default 18610) is Ranger's port, the host takes the
// next one and the command-line step the two after that.
// RANGER_CHECKS_DIR (default the system temp directory) holds the run's
// scratch directory, which is left for inspection.
// RANGER_CHECK_BROWSER=firefox runs the pages in Playwright's Firefox,
// once it is installed (see checks/README.md).

import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox } from "playwright";

const checks = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(checks, "..");
const rangerPort = Number(process.env.RANGER_CHECK_PORT ?? 18610);
const hostPort = rangerPort + 1;
const ranger = `http://127.0.0.1:${rangerPort}`;
const hostOrigin = `http://127.0.0.1:${hostPort}`;
const scratchRoot = process.env.RANGER_CHECKS_DIR ?? os.tmpdir();
fs.mkdirSync(scratchRoot, { recursive: true });
const scratch = fs.mkdtempSync(path.join(scratchRoot, "ranger-embed-"));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) {
    passed++;
    console.log(`ok        ${name}`);
  } else {
    failed++;
    const said = detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`;
    console.log(`FAIL      ${name}${said}`);
  }
}
const observed = (name, value) => console.log(`OBSERVED  ${name}: ${value}`);
const shots = path.join(scratch, "shots");
const shot = (page, name) => page.screenshot({ path: path.join(shots, `${name}.png`) });

// fixtures

const created = "2026-12-01";
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (root, ...args) =>
  execFileSync("git", ["-C", root, "-c", "user.name=check", "-c", "user.email=check@example.invalid", ...args], {
    encoding: "utf8",
    env: gitEnv,
  });

function project(name, files) {
  const root = path.join(scratch, "projects", name);
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "fixture");
  return root;
}

const tagsLine = (tags) => (tags.length ? `tags: [${tags.join(", ")}]\n` : "");
const v1 = (title, state, tags, body) => `---\ntitle: ${title}\nstate: ${state}\ncreated: ${created}\n${tagsLine(tags)}---\n\n${body}\n`;
const v2 = (title, state, tags, body) =>
  `---\ntitle: ${title}\nstate: ${state}\ncreated: ${created}\nsince: ${created}\n${tagsLine(tags)}---\n\n${body}\n`;

const roadmap = "docs/future/roadmap/";
const alpha = project("alpha", {
  [`${roadmap}alpha-only-card.md`]: v1("Alpha only card", "horizon", [], "Only the default project has this card."),
});
const bravoSlugs = ["lantern-beacon-one", "lantern-beacon-two", "lantern-without-beacon", "compass-rose", "staged-work"];
const bravo = project("bravo", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  "docs/future/.ranger/order.yaml": bravoSlugs.map((s) => `- ${s}\n`).join(""),
  "docs/future/lantern-beacon-one/index.md": v2("Lantern beacon one", "pending", ["story", "beacon"], "The first lantern."),
  "docs/future/lantern-beacon-two/index.md": v2("Lantern beacon two", "pending", ["story", "beacon"], "A second lantern, also a beacon."),
  "docs/future/lantern-without-beacon/index.md": v2("Lantern without beacon", "pending", ["story", "other"], "A lantern that is no beacon."),
  "docs/future/compass-rose/index.md": v2("Compass rose", "horizon", ["story", "needle"], "No light here."),
  "docs/future/signal-review/index.md": v2("Signal review", "evaluating", ["defect", "'C++ & #review'"], "A review of the signals."),
  "docs/future/staged-work/index.md": v2("Staged work", "building", ["epic"], "Work with a plan."),
  "docs/future/staged-work/plan.md": "---\nstages:\n  - one\n---\n\nThe plan's own words.\n",
  "docs/future/staged-work/stages/one.md": "---\nstatus: built\n---\n\nStage one text from the stage file. See [the plan](../plan.md#terms).\n",
});
const charlie = project("charlie", {
  [`${roadmap}charlie-lantern.md`]: v1("Charlie lantern", "horizon", ["beacon"], "A lantern on the charlie board."),
  [`${roadmap}charlie-compass.md`]: v1("Charlie compass", "horizon", ["needle"], "A compass on the charlie board."),
  [`${roadmap}charlie-map.md`]: v1("Charlie map", "inbox", [], "A map on the charlie board."),
});
// echo holds the design's ordering example. it starts with no order file.
const orderRel = "docs/future/.ranger/order.yaml";
const names4 = ["alpha", "bravo", "charlie", "delta"];
const itemRel = (slug) => `docs/future/${slug}/index.md`;
const ordered = (slug, state) =>
  `---\ntitle: Item ${slug}\nstate: ${state}\nsince: ${created}\ncreated: 2026-12-0${names4.indexOf(slug) + 1}\n---\n\nThe ${slug} item.\n`;
const echo = project("echo", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  ...Object.fromEntries(names4.map((slug) => [itemRel(slug), ordered(slug, slug === "delta" ? "inbox" : "pending")])),
});
// the shared vocabulary, beside the config the operator would have. foxtrot
// adds to it, golf and india use it as it is, and hotel opts out.
const metadataRel = "docs/future/.ranger/metadata.yaml";
const sharedMetadata = "tags: [spike]\nslots:\n  subsystem:\n    many: [ui, cli]\n";
// foxtrot has something for every field and condition a filter knows, and
// five captures waiting in Inbox.
const filterItem = (title, fields, body) => `---\ntitle: ${title}\ncreated: ${created}\n${fields}\n---\n\n${body}\n`;
const captures = [1, 2, 3, 4, 5].map((n) => `capture-${n}`);
const searchesRel = "docs/future/.ranger/searches.yaml";
const oldSearches = '"beacons": {q: "lantern", tag: "beacon"}\n';
const foxtrot = project("foxtrot", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [metadataRel]: "slots:\n  milestone:\n    one: []\n  source:\n    one: []\n",
  "docs/future/.ranger/order.yaml": "- playback\n- capture-3\n- device-audio\n",
  [searchesRel]: oldSearches,
  ...Object.fromEntries(captures.map((slug, i) => [itemRel(slug), filterItem(`Capture ${i + 1}`, "state: inbox", i ? "Later." : "The device goes\n  quiet. alpha")])),
  [itemRel("playback")]: filterItem("Playback", "state: horizon\ntags: [epic, strategic, spike]\nmilestone: beta", "Either this OR that, in beta. See [the cursor](../cursor-drift/index.md)."),
  [itemRel("cursor-drift")]: filterItem("Cursor drift", "state: pending\ntags: [defect, 'C++ & #review']\nsubsystem: [ui, viewer]\nsource: journal (May)", 'Say "hi" to C:\\audio. See [the log](../gone-missing/index.md).'),
  [itemRel("device-audio")]: filterItem("Device audio", "state: building\ntags: [story]", "A tale of lanterns."),
  "docs/future/device-audio/design.md": "The design.\n",
  "docs/future/device-audio/plan.md": "---\nmercurius: ready_to_build\nstages: [one]\n---\n\nThe plan.\n",
  "docs/future/device-audio/stages/one.md": "---\ntitle: One\n---\n\nStage one.\n",
  [itemRel("beacon")]: filterItem("Beacon", "state: building\ntags: [story, spike]", "The second lantern tale."),
  "docs/future/beacon/plan.md": "---\nstages: [one]\n---\n\nThe plan.\n",
  "docs/future/beacon/stages/one.md": "---\nstatus: built\n---\n\nStage one.\n",
});
// golf is where filters are saved. it starts with no filters file.
const filtersRel = "docs/future/.ranger/filters.yaml";
const golf = project("golf", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [itemRel("spray")]: filterItem("Spray", "state: inbox", "A capture."),
  [itemRel("rudder")]: filterItem("Rudder", "state: horizon\ntags: [epic]\nsubsystem: [ui]", "Steers. See [the keel](../keel/index.md)."),
  [itemRel("keel")]: filterItem("Keel", "state: pending\ntags: [story, strategic]", "Holds."),
  [itemRel("mast")]: filterItem("Mast", "state: pending\ntags: [defect]\nsubsystem: [ui]", "Leans."),
});
// hotel and india are where fields are edited. subsystem is one value in
// hotel and a list in india.
const jot = (body) => `---\ntitle: jot\nstate: inbox\ncreated: ${created}\n---\n\n${body}\n`;
const lamp = `---\ntitle: lamp\nstate: pending # soon\ncreated: ${created}\nx-owner: michael # not Ranger's\ntags: [story]\nsubsystem: [ui, viewer]\nmilestone: ""\n---\n\nLit.\n`;
const hotelMetadata = "inherit: false\ntags: [story]\nslots:\n  subsystem:\n    one: [daemon, ui]\n  milestone:\n    one: [v0.1.x, v0.2]\n";
const hotel = project("hotel", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [metadataRel]: hotelMetadata,
  [itemRel("jot")]: jot("Just a thought."),
  [itemRel("lamp")]: lamp,
});
const india = project("india", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [itemRel("lamp")]: lamp,
});
// juliet is where items are read: links, stages, a punchlist, requests.
const punchlist = [
  "---", "title: Punchlist", "state: building", `created: ${created}`, "tags: [punchlist]", "---", "",
  "    - [ ] a code example", "", "Two alike.", "",
  "- [ ] tighten", "", "Between them.", "", "- [ ] tighten", "    - [ ] the nested one", "",
  "```", "- [ ] fenced", "```", "", "## Notes", "", "- [ ] a note", "",
].join("\r\n");
const surveyIndex = (state) => `---\ntitle: Survey\nstate: ${state}\ncreated: ${created}\nneeds: ["Which harbor first?"]\n---\n\nSee [the soundings](stages/soundings.md) and [the plan](plan.md).\n`;
const chartStage = (more) => `---\ntitle: Charts\nstatus: built\nterminus: not_clean abc123\n${more}---\n\nDraw them. See [the terms](../plan.md#terms).\n`;
const kitIndex = (state) => `---\ntitle: Kit\nstate: ${state}\ncreated: ${created}\n---\n\nPack it.\n`;
const juliet = project("juliet", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [itemRel("harbor")]: filterItem("Harbor", "state: building", "Beside [the buoy](../buoy/index.md) and [one that is gone](../gone/index.md).\n\n## Notes\n\nThat [same buoy](../buoy/index.md), and [the charts](../survey/stages/charts.md)."),
  [itemRel("buoy")]: filterItem("Buoy", "state: pending", "It floats."),
  [itemRel("punchlist")]: punchlist,
  [itemRel("survey")]: surveyIndex("building"),
  "docs/future/survey/plan.md": "---\nmercurius: ready_to_build s_1\nstages: [soundings, charts]\n---\n\nThe shared words.\n\n## Terms\n\nAgreed.\n",
  "docs/future/survey/stages/soundings.md": "---\ntitle: Soundings\nstatus: built\naccepted: 2026-12-02\n---\n\nMeasure them.\n",
  "docs/future/survey/stages/charts.md": chartStage(""),
  [itemRel("loose")]: filterItem("Loose", "state: pending", "No plan here."),
  "docs/future/loose/stages/stray.md": "---\nneeds: [\"Keep this?\"]\n---\n\nA stage nobody listed.\n",
  [itemRel("kit")]: kitIndex("pending"),
  "docs/future/kit/plan.md": "---\nmercurius: ready_to_build s_2\nstages: [pack]\n---\n\nPack.\n",
  "docs/future/kit/stages/pack.md": "---\ntitle: Pack\n---\n\nPack it all.\n",
});
// kilo is where filters say which fields to show. its order has every item,
// so a drop says exactly where it went.
const kiloOrder = ["north", "east", "south", "west", "jot"];
const kilo = project("kilo", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [metadataRel]: "slots:\n  milestone:\n    one: [v1, v2]\n  source:\n    one: []\n",
  "docs/future/.ranger/order.yaml": kiloOrder.map((slug) => `- ${slug}\n`).join(""),
  [itemRel("north")]: filterItem("North", 'state: building\ntags: [epic]\nmilestone: v1\nneeds: ["Which way up?", "And how far?"]', "Up."),
  "docs/future/north/plan.md": "---\nstages: [one, two]\n---\n\nThe plan.\n",
  "docs/future/north/stages/one.md": "---\nstatus: built\nterminus: clean abc\n---\n\nOne.\n",
  "docs/future/north/stages/two.md": "---\ntitle: Two\n---\n\nTwo.\n",
  [itemRel("east")]: filterItem("East", "state: pending\ntags: [story]\nsubsystem: [ui, cli]\nmilestone: v2\nsource: review|rehearsal", "Right. See [south](../south/index.md)."),
  [itemRel("south")]: filterItem("South", "state: pending\ntags: [story]", "Down."),
  [itemRel("west")]: filterItem("West", "state: pending\ntags: [defect]\nsubsystem: [ui]", "Left."),
  [itemRel("jot")]: filterItem("Jot", "state: inbox", "- [x] one\n- [ ] two"),
});
// lima has the design's example for the metadata form, atlas, beam and crest,
// with a neighbor its filter hides, one nobody picks and one to repair.
const limaFields = {
  atlas: "state: building\ntags: [story, spike]\nmilestone: v0.1.x",
  beam: "state: pending # soon\nx-owner: michael\ntags: [story]\nsubsystem: [cli]",
  crest: "state: horizon\ntags: [epic, spike]\nsubsystem: [ui]",
  dune: "state: inbox\ntags: [story]",
  hush: "state: pending\ntags: [story, spike]\nmilestone: v0.1.x",
  wrong: "state: horizon\ntags: [story]\nmilestone: v0.1.x\nsubsystem: ui",
};
const limaItem = (slug, fields = limaFields[slug]) => filterItem(slug[0].toUpperCase() + slug.slice(1), fields, `The ${slug} item.`);
const lima = project("lima", {
  "docs/future/.ranger/version.yaml": "version: 2\n",
  [metadataRel]: "slots:\n  milestone:\n    one: [v0.1.x, v0.2]\n",
  [orderRel]: "- hush\n- beam\n",
  ...Object.fromEntries(Object.keys(limaFields).map((slug) => [itemRel(slug), limaItem(slug)])),
});
const roots = [alpha, bravo, charlie, echo, foxtrot, golf, hotel, india, juliet, kilo, lima];
const served = roots.map((root) => `${path.basename(root)}:true`).join(" ");
// status is git's porcelain lines, sorted.
const status = (root) => git(root, "status", "--porcelain").split("\n").filter(Boolean).sort().join("\n");
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");
const alphaBefore = read(alpha, `${roadmap}alpha-only-card.md`);

// Ranger: a scratch binary, serve --config over the checkouts

const manifest = path.join(repo, "ui/dist/embed/manifest.json");
if (!fs.existsSync(manifest)) {
  console.error(`${manifest} is missing: run make frontend first`);
  process.exit(2);
}
const bin = path.join(scratch, "ranger");
execFileSync("go", ["build", "-o", bin, "./cmd/ranger"], { cwd: repo, stdio: "inherit" });
// the config names configPort and --port overrides it; the command-line
// step checks that configPort applies without --port. the command-line
// step's second servers use sparePort.
const sparePort = rangerPort + 2;
const configPort = rangerPort + 3;
const config = path.join(scratch, "config.yaml");
const configText = `projects:\n${roots.map((root) => `  - root: ${root}\n`).join("")}default: alpha\nport: ${configPort}\n`;
fs.writeFileSync(config, configText);
const sharedPath = path.join(scratch, "home", ".config", "ranger", "metadata.yaml");
fs.mkdirSync(path.dirname(sharedPath), { recursive: true });
fs.writeFileSync(sharedPath, sharedMetadata);
const serveEnv = { PATH: process.env.PATH, HOME: path.join(scratch, "home"), XDG_CONFIG_HOME: path.join(scratch, "home", ".config") };
const serveLog = fs.openSync(path.join(scratch, "serve.log"), "w");
const server = spawn(bin, ["serve", "--config", "config.yaml", "--port", String(rangerPort)], {
  cwd: scratch,
  env: serveEnv,
  stdio: ["ignore", serveLog, serveLog],
});

// the host: host.html, and /ranger/{id}/ mapped onto Ranger for one project

const projectOf = { 7: "bravo", 9: "charlie" };
const proxied = [];
const violations = [];
const host = http.createServer((req, res) => {
  const url = new URL(req.url, hostOrigin);
  if (url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(fs.readFileSync(path.join(checks, "host.html")));
    return;
  }
  const m = url.pathname.match(/^\/ranger\/([^/]+)\/(.*)$/);
  const name = m && projectOf[m[1]];
  if (!name) {
    violations.push({ method: req.method, path: url.pathname + url.search });
    res.writeHead(404).end();
    return;
  }
  const rest = m[2];
  const via = req.headers["x-host-fetch"];
  const allowed =
    rest.startsWith("embed/") ||
    (rest.startsWith(`api/v1/projects/${name}/`) && via === name) ||
    rest.startsWith(`future/${name}/`) ||
    rest.startsWith(`roadmap/${name}/`);
  const record = { project: name, method: req.method, path: `/${rest}${url.search}`, viaFetch: via === name };
  proxied.push(record);
  if (!allowed) {
    violations.push(record);
    res.writeHead(403).end();
    return;
  }
  const upstream = http.request(
    { host: "127.0.0.1", port: rangerPort, method: req.method, path: `/${rest}${url.search}`, headers: { ...req.headers, host: `127.0.0.1:${rangerPort}` } },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});
await new Promise((resolve) => host.listen(hostPort, "127.0.0.1", resolve));

const browserType = process.env.RANGER_CHECK_BROWSER === "firefox" ? firefox : chromium;
let browser;

async function main() {
  if (!(await answers(ranger))) throw new Error("ranger serve did not answer; see serve.log");
  await cli();
  browser = await browserType.launch();
  observed("browser", `${browserType.name()} ${browser.version()}`);
  observed("scratch", scratch);
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);

  await standalone(page, "before");
  await embeddedV2(context, page);
  await embeddedV1(page);
  await lifecycle(page);
  await lostAnswers(page);
  await detection(page);
  await ordering(page);
  await filtering(page);
  await saving(context, page);
  await savedEmbedded(page);
  await fields(page);
  await reading(page);
  await layouts(page);
  await batching(page);
  await standalone(page, "after");

  check("the host refused no request", violations.length === 0, violations);
  const api = proxied.filter((r) => r.path.startsWith("/api/"));
  check("every API request the proxy saw came through the supplied fetch", api.length > 0 && api.every((r) => r.viaFetch));
  check("the proxy saw no project index read", !proxied.some((r) => r.path.startsWith("/api/v1/projects?") || r.path === "/api/v1/projects"));
  check("each project loaded its module from its own URL", ["bravo", "charlie"].every((p) => proxied.some((r) => r.project === p && /^\/embed\/embed-.*\.js$/.test(r.path))));
  check("alpha, the default, is untouched", status(alpha) === "" && read(alpha, `${roadmap}alpha-only-card.md`) === alphaBefore);
}

// answers waits for a Ranger at origin to serve its project index, and
// returns the index, or null after about ten seconds.
async function answers(origin) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`${origin}/api/v1/projects`);
      if (res.ok) return await res.json();
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
const names = (index) => (index?.projects ?? []).map((p) => `${p.name}:${p.available}`).sort().join(" ");

// refused runs a serve that must exit before binding, and returns its output.
function refused(args, cwd = scratch) {
  const run = spawnSync(bin, ["serve", ...args], { cwd, env: serveEnv, encoding: "utf8", timeout: 10000 });
  return { exited: run.status !== null && run.status !== 0, output: run.stdout + run.stderr };
}

// briefly runs a second serve on its own port and returns its index.
async function briefly(args, port, cwd = scratch) {
  const child = spawn(bin, ["serve", ...args], { cwd, env: serveEnv, stdio: "ignore" });
  const exited = new Promise((r) => child.once("exit", r));
  try {
    return await answers(`http://127.0.0.1:${port}`);
  } finally {
    child.kill();
    await exited;
  }
}

// the serve modes from the command line, before any page opens.
async function cli() {
  const index = await answers(ranger);
  check("serve --config: both conventions' checkouts are served", names(index) === served, names(index));
  check("serve --config: an explicit --port overrides the config's port", !(await fetch(`http://127.0.0.1:${configPort}/`).then(() => true, () => false)));

  const both = refused(["--project", "projects/bravo", "--config", "config.yaml"]);
  check("serve: an explicit --project with --config refuses", both.exited && both.output.includes("none of the others"), both.output);
  for (const flag of ["--project", "--config"]) {
    const empty = refused([`${flag}=`, "--port", String(sparePort)]);
    check(`serve: an explicitly empty ${flag} refuses`, empty.exited && empty.output.includes(`${flag} is empty`), empty.output);
  }
  const missing = refused(["--project", "projects/nowhere", "--port", String(sparePort)]);
  check("serve: a missing --project directory refuses before discovery", missing.exited && missing.output.includes("--project projects/nowhere"), missing.output);

  const relative = await briefly(["--project", "bravo/docs/future/compass-rose", "--port", String(sparePort)], sparePort, path.join(scratch, "projects"));
  check("serve --project: a relative subdirectory discovers v2 bravo upward", names(relative) === "bravo:true", names(relative));
  const absolute = await briefly(["--project", path.join(charlie, "docs/future/roadmap"), "--port", String(sparePort)], sparePort);
  check("serve --project: an absolute subdirectory discovers v1 charlie upward", names(absolute) === "charlie:true", names(absolute));
  const cwd = await briefly(["--port", String(sparePort)], sparePort, path.join(alpha, "docs"));
  check("serve: without --project it discovers from the working directory", names(cwd) === "alpha:true", names(cwd));
  const configured = await briefly(["--config", config], configPort);
  check("serve --config: without --port it binds the config's port", names(configured) === served, names(configured));

  // reload, read through the project index, which looks up the config on
  // every request: a missing root degrades only its project, a broken file
  // fails the index until it heals, and the listener stays where it was
  // bound.
  fs.writeFileSync(config, `projects:\n${[...roots, path.join(scratch, "projects", "delta")].map((root) => `  - root: ${root}\n`).join("")}default: alpha\nport: ${sparePort}\n`);
  const grown = await answers(ranger);
  check("reload: an added project shows in the next index, unavailable while its root is missing", names(grown) === served.replace("echo", "delta:false echo"), names(grown));
  check("reload: a port edit does not move the listener", !(await fetch(`http://127.0.0.1:${sparePort}/`).then(() => true, () => false)));
  fs.writeFileSync(config, "projects: [\n");
  const broken = await fetch(`${ranger}/api/v1/projects`);
  const brokenBody = await broken.text();
  check("reload: a broken config fails the index plainly and the server stays up", !broken.ok && brokenBody.includes("yaml:"), brokenBody);
  fs.writeFileSync(config, configText);
  const healed = await answers(ranger);
  check("reload: the next good save heals", names(healed) === served, names(healed));
}

// standalone Ranger, before and after the embedded steps
async function standalone(page, when) {
  await page.goto(`${ranger}/`);
  await page.waitForURL(`${ranger}/p/alpha`);
  await page.getByText("Alpha only card").waitFor();
  check(`standalone ${when}: the bare / opens the default project`, (await page.title()) === "alpha — ranger");
  check(`standalone ${when}: the selector and mark are there`, (await page.locator(".project-selector").count()) === 1 && (await page.locator(".mark").count()) === 1);
  check(
    `standalone ${when}: the house face still loads`,
    await page.evaluate(async () => {
      await document.fonts.ready;
      const faces = await document.fonts.load('16px "Source Serif 4 Variable"');
      return getComputedStyle(document.body).fontFamily.includes("Source Serif 4 Variable") && faces.length > 0;
    }),
  );
  await page.goto(`${ranger}/p/bravo?filter=lantern`);
  await filteredTo(page, ["lantern-beacon-one", "lantern-beacon-two", "lantern-without-beacon"]);
  await page.locator(".v2-card", { hasText: "Lantern beacon one" }).locator(".card-link").click();
  await page.waitForURL(`${ranger}/p/bravo/i/lantern-beacon-one`);
  await page.locator(".item-title-row h2", { hasText: "Lantern beacon one" }).waitFor();
  await page.goBack();
  await page.waitForURL(`${ranger}/p/bravo?filter=lantern`);
  await filteredTo(page, ["lantern-beacon-one", "lantern-beacon-two", "lantern-without-beacon"]);
  check(`standalone ${when}: a filter, an item and Back`, (await filterBox(page).inputValue()) === "lantern" && (await listed(page)).length === 3, await listed(page));
  check(`standalone ${when}: the tab title is Ranger's`, (await page.title()) === "bravo — ranger");
}

const hashIs = (page, hash) => page.waitForFunction((h) => location.hash === h, hash);
const logLength = (page) => page.evaluate(() => window.host.log.length);
const logSince = (page, n) => page.evaluate((n) => window.host.log.slice(n), n);
async function quiet(page, project, ms) {
  const from = await logLength(page);
  await page.waitForTimeout(ms);
  return (await logSince(page, from)).filter((e) => e.project === project);
}
const listeners = (page) =>
  page.evaluate(() => {
    const kinds = ["window:popstate", "window:hashchange", "window:keydown", "document:visibilitychange", "document:selectionchange"];
    return Object.fromEntries(kinds.map((k) => [k, window.host.listeners[k] ?? 0]));
  });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const minus = (a, b) => Object.fromEntries(Object.entries(a).map(([k, n]) => [k, n - (b[k] ?? 0)]));
// bravo's listener balance on its roadmap, measured at its first mount.
let bravoListeners = null;

// edges is what is painted on an item's edges, as rgb: the middle of the
// top and bottom ones and, a fraction of the way down, the left one. each
// sample is 2px in, past a card's border and inside a 3px mark.
async function edges(page, item, down) {
  const b = await item.boundingBox();
  const at = async (x, y) => {
    const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
    return page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const ink = document.createElement("canvas").getContext("2d");
      ink.drawImage(img, 0, 0);
      return [...ink.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, png.toString("base64"));
  };
  const middle = b.x + b.width / 2;
  return {
    top: await at(middle, b.y + 1.5),
    bottom: await at(middle, b.y + b.height - 2.5),
    left: await at(b.x + 1.5, b.y + b.height * down),
  };
}
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 10);
const slate = [70, 87, 107];
const slateOnDark = [190, 208, 225];

// pane is a pane's locator, or the page itself in standalone Ranger.
const lane = (pane, state) => pane.locator(".lane", { has: (pane.page?.() ?? pane).locator("h2", { hasText: state }) });
const header = (pane, state) => lane(pane, state).locator("h2");

// drag moves a card with the pointer, as dnd-kit needs: press, a small
// move past its activation distance, then on to the target and release.
// dnd-kit swallows every click on the document for 50 ms after a drag
// ends, the host's included, and the dragged copy flies home over 250 ms
// and takes any press on it, so it waits both out as a hand would.
async function drag(page, source, target, down) {
  await pick(page, source);
  await over(page, target, down);
  await release(page);
}

async function pick(page, source) {
  const a = await source.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 4 });
  await page.waitForTimeout(100);
}

// over moves a held card to a point down its target, 0 at the top edge and
// 1 at the bottom, or near the top of a tall one when down is left out.
async function over(page, target, down) {
  const b = await target.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + (down === undefined ? Math.min(b.height / 2, 90) : b.height * down), { steps: 15 });
  await page.waitForTimeout(150);
}

async function release(page) {
  await page.mouse.up();
  await page.waitForTimeout(320);
}

async function until(test, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    if (await test()) return true;
  }
  return test();
}

// a view's filter: its input, the slugs it leaves in view in order, and a
// wait for them. a pane is an embedded view, or the page standalone.
const filterBox = (pane) => pane.getByRole("combobox", { name: /^filter the/ });
const selectAll = (pane) => pane.getByRole("checkbox", { name: "Select all visible items", exact: true });
const listed = (pane) =>
  pane.locator(".card-link, tr.queue-row td:first-child > a.item-link").evaluateAll((els) => els.map((el) => decodeURIComponent(el.href.split("/i/")[1])));
async function filteredTo(pane, want) {
  let seen;
  const ok = await until(async () => same((seen = (await listed(pane)).sort()), [...want].sort()));
  if (!ok) throw new Error(`the view shows ${JSON.stringify(seen)}, not ${JSON.stringify(want)}`);
}
// asked runs the same filter in the CLI and returns the slugs, in its order.
function asked(root, view, expression) {
  const run = spawnSync(bin, [view, "--filter", expression], { cwd: root, env: serveEnv, encoding: "utf8" });
  return { ok: run.status === 0, slugs: slugsIn(run.stdout), error: run.stderr };
}
function slugsIn(printed) {
  return printed.split("\n").filter((l) => l.startsWith("  - ")).map((l) => l.match(/^  - (?:.*\(([^()]+)\)|(\S+))/).slice(1).find(Boolean));
}
// midTerm types tag: in a view that shows the items in before, and checks where
// the diagnostic is while the completion menu is open and after it closes.
async function midTerm(page, pane, name, before, last) {
  const box = filterBox(pane);
  const said = pane.locator(".view-filter-error");
  const top = async () => (await pane.locator(".board, .v2-table").boundingBox()).y;
  // what a pointer on the message's middle would touch, and where it sits.
  const place = () =>
    said.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const seen = [0.1, 0.9].every((at) => el.contains(el.getRootNode().elementFromPoint(b.x + 8, b.y + b.height * at)));
      return { seen, menu: Boolean(el.closest(".view-filter-menu")), option: Boolean(el.closest("[role=listbox], [role=option]")) };
    });
  await box.fill("");
  await filteredTo(pane, before);
  const still = await top();
  const tops = [];
  for (const key of "tag:") {
    await box.press(key);
    await page.waitForTimeout(120);
    tops.push(await top());
  }
  await said.waitFor();
  const open = await place();
  check(`menu, ${name}: the diagnostic shows whole in the open menu, apart from its terms`, (await said.count()) === 1 && open.seen && open.menu && !open.option, open);
  await shot(page, `menu-${name}`);
  await said.click();
  check(`menu, ${name}: a click on it picks nothing and closes nothing`, (await box.inputValue()) === "tag:" && (await place()).menu);
  await box.press("Escape");
  const closed = await place();
  check(`menu, ${name}: closed, the diagnostic is under the line`, (await said.count()) === 1 && closed.seen && !closed.menu && (await pane.locator(".view-filter [role=option]").count()) === 0, closed);
  await shot(page, `menu-${name}-closed`);
  await box.press("ArrowDown");
  await pane.locator(".view-filter [role=option]").first().waitFor();
  tops.push(await top());
  for (let i = 0; i < 8; i++) await box.press("ArrowDown");
  check(`menu, ${name}: the arrows stop at the last term`, (await pane.locator("[role=option][aria-selected=true]").textContent()) === last && (await place()).menu);
  await box.press("Enter");
  tops.push(await top());
  await page.waitForTimeout(200);
  tops.push(await top());
  check(`menu, ${name}: a term is finished without moving the view`, (await box.inputValue()) === `${last} ` && (await said.count()) === 0 && tops.every((y) => y === still), { still, tops });
  await box.fill("");
  await filteredTo(pane, before);
}
const lanterns = ["lantern-beacon-one", "lantern-beacon-two"];

async function embeddedV2(context, page) {
  await page.goto(`${hostOrigin}/#/c/1`);
  const pageShape = await page.evaluate(() => ({
    styles: document.querySelectorAll("style, link[rel=stylesheet]").length,
    head: document.head.children.length,
    body: document.body.children.length,
  }));
  const pane = page.locator("#pane-bravo");
  const beforeBravo = await listeners(page);
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  bravoListeners = minus(await listeners(page), beforeBravo);
  observed("bravo's listener balance on its roadmap", JSON.stringify(bravoListeners));
  check("bravo: mounts the named project, not the server's default", (await pane.getByText("Alpha only card").count()) === 0);
  check("bravo: no mark, selector or index in the embedded header", (await pane.locator(".mark, .project-selector").count()) === 0);
  check("bravo: the host keeps its tab title", (await page.title()) === "embed host");

  // a filter with every character an address could trip on, in the queue
  const odd = 'tag:"C++ & #review"';
  const inHash = () => page.evaluate(() => new URLSearchParams(location.hash.split("?")[1]).get("filter"));
  await pane.getByRole("link", { name: "queue", exact: true }).click();
  await hashIs(page, "#/r/7/queue?filter=");
  const oddFrom = await logLength(page);
  await filterBox(pane).fill(odd);
  await filteredTo(pane, ["signal-review"]);
  const oddCli = () => asked(bravo, "queue", odd).slugs;
  const oddReads = (await logSince(page, oddFrom)).filter((e) => e.path.includes("/v2/project?"));
  check("bravo: the host's fragment decodes to the filter", (await inHash()) === odd, await page.evaluate(() => location.hash));
  check("bravo: and so does the project read", oddReads.length > 0 && oddReads.every((e) => new URL(e.path, hostOrigin).searchParams.get("filter") === odd), oddReads);
  check("bravo: the queue shows what the CLI selects", same(await listed(pane), oddCli()), [await listed(pane), oddCli()]);
  await shot(page, "bravo-queue-filtered");
  await pane.getByRole("link", { name: "Signal review" }).click();
  await hashIs(page, "#/r/7/i/signal-review");
  await pane.locator(".item-title-row h2", { hasText: "Signal review" }).waitFor();
  await page.goBack();
  await filteredTo(pane, ["signal-review"]);
  check("bravo: Back from the match restores the filter whole", (await inHash()) === odd && (await filterBox(pane).inputValue()) === odd && same(await listed(pane), oddCli()));

  // the roadmap keeps a filter of its own, and both survive the host
  // showing something else
  await pane.getByRole("link", { name: "roadmap", exact: true }).click();
  await hashIs(page, "#/r/7?filter=");
  await filterBox(pane).fill("lantern tag:beacon");
  await hashIs(page, "#/r/7?filter=lantern+tag%3Abeacon");
  await filteredTo(pane, lanterns);
  const resultHref = await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).locator(".card-link").getAttribute("href");
  check("bravo: a result's href is a host address", resultHref === "/#/r/7/i/lantern-beacon-one", resultHref);
  await page.getByRole("button", { name: "conversation" }).click();
  await hashIs(page, "#/c/1");
  const filteredHidden = await quiet(page, "bravo", 4500);
  check("bravo: a filtered view reads nothing while hidden", filteredHidden.length === 0, filteredHidden);
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await hashIs(page, "#/r/7?filter=lantern+tag%3Abeacon");
  check("bravo: coming back from the host leaves the same work in view", (await filterBox(pane).inputValue()) === "lantern tag:beacon" && same((await listed(pane)).sort(), lanterns), await listed(pane));
  await pane.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(pane, ["signal-review"]);
  check("bravo: each view kept its own filter", (await filterBox(pane).inputValue()) === odd);

  // the same link opened in another tab
  const tab = await context.newPage();
  await tab.goto(hostOrigin + resultHref);
  await tab.locator("#pane-bravo .item-title-row h2", { hasText: "Lantern beacon one" }).waitFor();
  check("bravo: the link opens the item in another tab", true);
  await tab.close();

  // a request's link opens the stage's own text, read through the host's
  // fetch, and holds when the page is loaded there and when the file changes
  await page.evaluate(() => (location.hash = "#/r/7/i/staged-work"));
  const stageLink = pane.locator(".needs-block a", { hasText: "one" });
  check("bravo: a section link keeps its fragment inside the route", (await stageLink.getAttribute("href")) === "/#/r/7/i/staged-work#stage-one");
  await stageLink.click();
  await hashIs(page, "#/r/7/i/staged-work#stage-one");
  await pane.getByText("Stage one text from the stage file.").waitFor();
  await pane.locator(".item-body").getByRole("link", { name: "the plan" }).click();
  await hashIs(page, "#/r/7/i/staged-work#plan");
  await pane.getByText("The plan's own words.").waitFor();
  await page.goBack();
  await pane.getByText("Stage one text from the stage file.").waitFor();
  check("bravo: a stage's link opens the shared plan, and Back the stage", (await page.evaluate(() => location.hash)) === "#/r/7/i/staged-work#stage-one");
  const direct = await context.newPage();
  await direct.goto(`${hostOrigin}/#/r/7/i/staged-work#stage-one`);
  await direct.locator("#pane-bravo").getByText("Stage one text from the stage file.").waitFor();
  check("bravo: a stage's address opens on it", true);
  await direct.close();
  const stageRel = "docs/future/staged-work/stages/one.md";
  const stageText = read(bravo, stageRel);
  fs.writeFileSync(path.join(bravo, stageRel), `${stageText}\nAdded on disk.\n`);
  await pane.getByText("Added on disk.").waitFor();
  check("bravo: a stage edited on disk shows, with the same stage open", (await page.evaluate(() => location.hash)) === "#/r/7/i/staged-work#stage-one");
  fs.writeFileSync(path.join(bravo, stageRel), stageText);
  const texts = (await page.evaluate(() => window.host.log)).filter((e) => e.path.includes("/future/bravo/staged-work/"));
  check("bravo: the plan and stage text came through the supplied fetch", texts.some((e) => e.path.endsWith("/stages/one.md")) && texts.some((e) => e.path.endsWith("/plan.md")));

  // an edit saved through the supplied fetch
  await page.evaluate(() => (location.hash = "#/r/7?filter="));
  await pane.locator(".v2-card", { hasText: "Compass rose" }).locator(".card-link").click();
  await hashIs(page, "#/r/7/i/compass-rose");
  await pane.getByRole("button", { name: "edit", exact: true }).click();
  await pane.getByRole("button", { name: "+ add field" }).click();
  await pane.getByRole("button", { name: "subsystem", exact: true }).click();
  await pane.getByRole("option", { name: "cli" }).click();
  await shot(page, "bravo-editor-light");
  await pane.locator("#editor-body").fill("No light here. Edited in the embed.");
  await pane.getByRole("button", { name: "save", exact: true }).click();
  await hashIs(page, "#/r/7?filter=");
  const saved = read(bravo, "docs/future/compass-rose/index.md");
  check("bravo: the save landed", saved.includes("Edited in the embed.") && saved.includes("tags: [story, needle]\nsubsystem:\n  - cli\n---\n"));
  check("bravo: the save went through the supplied fetch", (await page.evaluate(() => window.host.log)).some((e) => e.method === "PATCH" && e.path.endsWith("/v2/items/compass-rose/fields")));
  check(
    "bravo: only bravo's intended files changed",
    status(bravo) === " M docs/future/compass-rose/index.md",
    status(bravo),
  );
  check("bravo: alpha and charlie are clean", status(alpha) === "" && status(charlie) === "");

  // a conflicting edit is refused
  await pane.locator(".v2-card", { hasText: "Lantern without beacon" }).locator(".card-link").click();
  await hashIs(page, "#/r/7/i/lantern-without-beacon");
  await pane.getByRole("button", { name: "edit", exact: true }).click();
  const elsewhere = v2("Lantern without beacon", "pending", ["story", "other"], "Changed by another hand.");
  fs.writeFileSync(path.join(bravo, "docs/future/lantern-without-beacon/index.md"), elsewhere);
  await pane.locator("#editor-body").fill("Changed in the embed.");
  await pane.getByRole("button", { name: "save", exact: true }).click();
  await pane.getByText("The file changed on disk. Your unsaved draft is still open.").waitFor();
  check("bravo: a conflicting save is refused and the other hand's bytes stay", read(bravo, "docs/future/lantern-without-beacon/index.md") === elsewhere);
  check("bravo: the refused draft is still open", (await pane.locator("#editor-body").inputValue()) === "Changed in the embed.");
  await pane.getByRole("button", { name: "cancel", exact: true }).click();

  // polling while shown, hidden and shown again, on an item page
  await page.evaluate(() => (location.hash = "#/r/7/i/lantern-beacon-one"));
  await pane.locator(".item-title-row h2", { hasText: "Lantern beacon one" }).waitFor();
  const shownReads = await quiet(page, "bravo", 4500);
  const projectReads = (reads) => reads.filter((e) => e.path.endsWith("/v2/project")).length;
  const itemReads = (reads) => reads.filter((e) => e.path.endsWith("/v2/items/lantern-beacon-one")).length;
  observed("bravo reads in 4.5 s shown", `${projectReads(shownReads)} project, ${itemReads(shownReads)} item`);
  check("bravo: the project and the item poll while shown", projectReads(shownReads) >= 2 && itemReads(shownReads) >= 2);
  await page.getByRole("button", { name: "conversation" }).click();
  await hashIs(page, "#/c/1");
  const hiddenReads = await quiet(page, "bravo", 5000);
  check("bravo: nothing is read while the host shows something else", hiddenReads.length === 0, hiddenReads);
  const back = await logLength(page);
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await hashIs(page, "#/r/7/i/lantern-beacon-one");
  await page.waitForTimeout(600);
  const resumed = (await logSince(page, back)).filter((e) => e.project === "bravo");
  check("bravo: coming back reads the project and the item at once", projectReads(resumed) >= 1 && itemReads(resumed) >= 1, resumed);

  // an unfinished edit, hidden and shown again
  await pane.getByRole("button", { name: "edit", exact: true }).click();
  await pane.locator("#editor-body").fill("Unsaved words, half written");
  await page.getByRole("button", { name: "conversation" }).click();
  await page.getByLabel("reply").fill("a reply in the host");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await hashIs(page, "#/r/7/i/lantern-beacon-one");
  check("bravo: the unfinished edit is still there", (await pane.locator("#editor-body").inputValue()) === "Unsaved words, half written");
  check("bravo: the host's draft is still there", (await page.getByLabel("reply").inputValue()) === "a reply in the host");
  await pane.getByRole("button", { name: "cancel", exact: true }).click();

  // palette and isolation
  await page.evaluate(() => (location.hash = "#/r/7?filter="));
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  const paint = () =>
    page.evaluate(() => {
      const shadow = document.getElementById("pane-bravo").shadowRoot;
      const style = (selector) => getComputedStyle(shadow.querySelector(selector));
      return {
        bg: style(".embedded").backgroundColor,
        text: style(".embedded").color,
        font: style(".embedded").fontFamily,
        card: style(".v2-card").backgroundColor,
        lane: style(".lane").backgroundColor,
      };
    });
  // the drop mark's colour follows the host's color-scheme. each drag ends
  // on the card's own lane, so nothing is written.
  const held = async () => {
    const target = pane.locator(".v2-card", { hasText: "Lantern beacon one" });
    await pick(page, pane.locator(".v2-card", { hasText: "Compass rose" }));
    await over(page, target, 0.8);
    const seen = await edges(page, target, 0.5);
    await shot(page, `bravo-drop-${await page.evaluate(() => document.documentElement.className || "light")}`);
    await over(page, header(pane, "horizon"));
    await release(page);
    return seen.bottom;
  };
  const light = await paint();
  const onLight = await held();
  check("palette: the drop mark is slate on the host's light palette", near(onLight, slate), onLight);
  await shot(page, "bravo-roadmap-light");
  check(
    "palette: Ranger takes the host's light palette and face",
    light.bg === "rgb(251, 250, 247)" && light.text === "rgb(29, 27, 22)" && light.card === "rgb(251, 250, 247)" && light.lane === "rgb(239, 236, 228)" && light.font.includes("Georgia"),
    light,
  );
  await page.getByRole("button", { name: "palette" }).click();
  const dark = await paint();
  const onDark = await held();
  check("palette: and pale slate on its dark one", near(onDark, slateOnDark), onDark);
  await shot(page, "bravo-roadmap-dark");
  await page.evaluate(() => (location.hash = "#/r/7/i/staged-work#stage-one"));
  await pane.getByText("Stage one text from the stage file.").waitFor();
  await shot(page, "bravo-item-dark");
  await pane.getByRole("button", { name: "edit", exact: true }).click();
  await shot(page, "bravo-editor-dark");
  await pane.getByRole("button", { name: "cancel", exact: true }).click();
  await page.evaluate(() => (location.hash = "#/r/7/queue?filter="));
  await pane.locator(".queue-row", { hasText: "Lantern beacon two" }).hover();
  await shot(page, "bravo-queue-dark");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { async writeText(text) { window.picked = text; } } });
  });
  await pane.getByRole("checkbox", { name: "pick Lantern beacon two" }).click();
  check("embedded: one pick puts a dash in the Queue header", await selectAll(pane).evaluate((el) => el.indeterminate));
  await pane.getByRole("button", { name: "Copy as plain text" }).click();
  check("embedded: a Queue pick gives the repository path", (await page.evaluate(() => window.picked)) === "docs/future/lantern-beacon-two/");
  await page.evaluate(() => delete navigator.clipboard);
  // one Apply from the mounted pane, through the host's fetch, then put back
  const two = read(bravo, itemRel("lantern-beacon-two"));
  await pane.getByRole("checkbox", { name: "pick Lantern beacon two" }).click();
  await pane.getByRole("button", { name: "Edit metadata" }).click();
  await pane.locator(".batch-form").getByRole("button", { name: "subsystem", exact: true }).click();
  await page.keyboard.type("ui");
  await pane.locator(".marks ins", { hasText: "ui" }).waitFor();
  await shot(page, "bravo-metadata-dark");
  await pane.getByRole("button", { name: "apply", exact: true }).click();
  await pane.getByText("1 item updated").waitFor();
  check("embedded: metadata is applied to the picked item", read(bravo, itemRel("lantern-beacon-two")) === two.replace("beacon]\n", "beacon]\nsubsystem:\n  - ui\n"), read(bravo, itemRel("lantern-beacon-two")));
  check("embedded: and went through the supplied fetch", (await page.evaluate(() => window.host.log)).filter((e) => e.method === "PATCH" && e.path.endsWith("/v2/metadata")).length === 1);
  fs.writeFileSync(path.join(bravo, itemRel("lantern-beacon-two")), two);
  await page.evaluate(() => (location.hash = "#/r/7/queue?filter=beacon"));
  await filteredTo(pane, [...lanterns, "lantern-without-beacon"]);
  await filterBox(pane).press("End");
  await filterBox(pane).pressSequentially(" tag:st");
  await pane.getByRole("option", { name: "tag:story" }).waitFor();
  await shot(page, "bravo-filter-dark");
  const all = [...bravoSlugs, "signal-review"];
  await midTerm(page, pane, "embedded-queue-dark", all, "tag:story");
  await pane.getByRole("link", { name: "roadmap", exact: true }).click();
  await midTerm(page, pane, "embedded-roadmap-dark", all, "tag:story");
  await page.evaluate(() => (location.hash = "#/r/7?filter="));
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  check("palette: and follows the host to its dark palette", dark.bg === "rgb(23, 24, 27)" && dark.text === "rgb(230, 227, 218)" && dark.lane === "rgb(32, 34, 39)", dark);
  await page.getByRole("button", { name: "palette" }).click();
  const isolation = await page.evaluate(() => {
    const shadow = document.getElementById("pane-bravo").shadowRoot;
    return {
      hostApp: getComputedStyle(document.querySelector(".app")).display,
      hostCard: getComputedStyle(document.getElementById("host-card")).borderTopWidth,
      rangerApp: getComputedStyle(shadow.querySelector(".app")).display,
      rangerCard: getComputedStyle(shadow.querySelector(".v2-card")).borderTopWidth,
      rangerButton: getComputedStyle(shadow.querySelector("header button")).backgroundColor,
      styles: document.querySelectorAll("style, link[rel=stylesheet]").length,
      head: document.head.children.length,
      body: document.body.children.length,
      adopted: document.adoptedStyleSheets.length,
    };
  });
  check("isolation: Ranger's rules leave the host's elements alone", isolation.hostApp === "grid" && isolation.hostCard === "5px", isolation);
  check("isolation: the host's rules leave Ranger's elements alone", isolation.rangerApp === "flex" && isolation.rangerCard !== "5px" && isolation.rangerButton !== "rgb(0, 255, 0)", isolation);
  check(
    "isolation: nothing was added to the host's document",
    isolation.styles === pageShape.styles && isolation.head === pageShape.head && isolation.body === pageShape.body && isolation.adopted === 0,
    { before: pageShape, after: isolation },
  );

  // a drag across lanes inside the shadow root
  await drag(page, pane.locator(".v2-card", { hasText: "Compass rose" }), header(pane, "pending"));
  const moved = await until(() => read(bravo, "docs/future/compass-rose/index.md").includes("state: pending"));
  check("bravo: a card dragged into another lane changes its state", moved);
  check("bravo: the drag went through the supplied fetch", (await page.evaluate(() => window.host.log)).some((e) => e.method === "POST" && e.path.endsWith("/v2/items/compass-rose/state")));
  check("bravo: a drop on a lane's header leaves the order file alone", read(bravo, orderRel) === bravoSlugs.map((s) => `- ${s}\n`).join(""));
  check("bravo: the drag stays on the roadmap", (await page.evaluate(() => location.hash)) === "#/r/7?filter=");
}

async function embeddedV1(page) {
  const pane = page.locator("#pane-charlie");
  await page.getByRole("button", { name: "Ranger for charlie" }).click();
  await hashIs(page, "#/r/9");
  await pane.locator(".card", { hasText: "Charlie lantern" }).waitFor();
  check("charlie: the v1 board mounts the named project", (await pane.getByText("Alpha only card").count()) === 0);
  check("charlie: no mark or selector in the embedded header", (await pane.locator(".mark, .project-selector").count()) === 0);
  await shot(page, "charlie-board-light");
  const bravoWhileCharlie = await quiet(page, "bravo", 4500);
  const boardReads = (await logSince(page, 0)).filter((e) => e.project === "charlie" && e.path.endsWith("/board"));
  check("charlie: bravo is silent while charlie is shown", bravoWhileCharlie.length === 0, bravoWhileCharlie);
  check("charlie: the board polls through the supplied fetch", boardReads.length >= 2);

  // search and a tag filter
  await pane.locator(".search-box").fill("lantern");
  await pane.locator(".card", { hasText: "Charlie compass" }).waitFor({ state: "detached" });
  check("charlie: search narrows the board", (await pane.locator(".card", { hasText: "Charlie lantern" }).count()) === 1);
  check("charlie: the search went through the supplied fetch", (await page.evaluate(() => window.host.log)).some((e) => e.path === "/ranger/9/api/v1/projects/charlie/search?q=lantern"));
  await pane.locator(".search-box").press("Escape");
  await pane.locator(".card", { hasText: "Charlie compass" }).waitFor();
  await pane.locator(".card", { hasText: "Charlie lantern" }).locator(".tag-pill", { hasText: "beacon" }).click();
  await pane.locator(".filter-bar").waitFor();
  check("charlie: a tag filter narrows the board", (await pane.locator(".card", { hasText: "Charlie compass" }).count()) === 0);
  await pane.getByRole("button", { name: "clear" }).click();

  // the modal and an unfinished raw edit, hidden and shown again
  await pane.locator(".card", { hasText: "Charlie compass" }).click();
  const modal = pane.locator(".modal-item");
  await modal.waitFor();
  const boxes = await page.evaluate(() => {
    const shadow = document.getElementById("pane-charlie").shadowRoot;
    const r = (el) => el.getBoundingClientRect().toJSON();
    return { pane: r(document.getElementById("pane-charlie")), backdrop: r(shadow.querySelector(".modal-backdrop")) };
  });
  check(
    "charlie: the modal covers the view, not the host's page",
    boxes.backdrop.left >= boxes.pane.left - 1 && boxes.backdrop.right <= boxes.pane.right + 1 && boxes.backdrop.top >= boxes.pane.top - 1,
    boxes,
  );
  await shot(page, "charlie-modal-light");
  await modal.getByRole("button", { name: "edit raw content" }).click();
  const raw = modal.locator("textarea.raw-editor");
  const draft = (await raw.inputValue()) + "Unsaved v1 words.\n";
  await raw.fill(draft);
  await page.getByRole("button", { name: "conversation" }).click();
  await page.getByLabel("reply").click();
  await page.keyboard.press("Escape");
  const charlieHidden = await quiet(page, "charlie", 4500);
  check("charlie: nothing is read while hidden", charlieHidden.length === 0, charlieHidden);
  await page.getByRole("button", { name: "Ranger for charlie" }).click();
  await hashIs(page, "#/r/9");
  check("charlie: Escape in the host left the modal and its edit", (await modal.count()) === 1 && (await raw.inputValue()) === draft);
  await modal.getByRole("button", { name: "save", exact: true }).click();
  await modal.getByRole("button", { name: "edit raw content" }).waitFor();
  check("charlie: the save landed", read(charlie, `${roadmap}charlie-compass.md`) === draft);
  check("charlie: the save went through the supplied fetch", (await page.evaluate(() => window.host.log)).some((e) => e.method === "PUT" && e.path.endsWith("/items/charlie-compass.md/content")));
  check("charlie: only the intended file changed", status(charlie) === ` M ${roadmap}charlie-compass.md`, status(charlie));
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached" });

  // a conflicting v1 save
  await pane.locator(".card", { hasText: "Charlie map" }).click();
  await modal.getByRole("button", { name: "edit raw content" }).click();
  const elsewhere = v1("Charlie map", "inbox", [], "Changed by another hand.");
  fs.writeFileSync(path.join(charlie, `${roadmap}charlie-map.md`), elsewhere);
  await raw.fill(v1("Charlie map", "inbox", [], "Changed in the embed."));
  await modal.getByRole("button", { name: "save", exact: true }).click();
  await pane.locator(".notice", { hasText: "changed on disk — reloaded" }).waitFor();
  check("charlie: a conflicting save is refused and the other hand's bytes stay", read(charlie, `${roadmap}charlie-map.md`) === elsewhere);
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "detached" });

  // a drag across lanes inside the shadow root
  await drag(page, pane.locator(".card", { hasText: "Charlie map" }), lane(pane, "researching"));
  const moved = await until(() => read(charlie, `${roadmap}charlie-map.md`).includes("state: researching"));
  check("charlie: a card dragged into another lane changes its state", moved);
  check("charlie: the drag went through the supplied fetch", (await page.evaluate(() => window.host.log)).some((e) => e.method === "POST" && e.path.endsWith("/items/charlie-map.md/state")));
  check("charlie: the dragged card shows in its new lane", (await lane(pane, "researching").locator(".card", { hasText: "Charlie map" }).count()) === 1);
}

async function lifecycle(page) {
  const pane = page.locator("#pane-bravo");
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await hashIs(page, "#/r/7?filter=");
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  await page.waitForTimeout(500);
  const projectReads = (reads) => reads.filter((e) => e.path.endsWith("/v2/project")).length;
  const first = projectReads(await quiet(page, "bravo", 6500));
  const mounted = await listeners(page);
  observed("bravo project reads in 6.5 s, first mount", first);

  await page.evaluate(() => window.host.unmount("bravo"));
  const afterUnmount = await listeners(page);
  const gone = await quiet(page, "bravo", 4500);
  check("unmount: the view is gone from its shadow root", await page.evaluate(() => document.getElementById("pane-bravo").shadowRoot.childElementCount === 0));
  check("unmount: no reads after unmount", gone.length === 0, gone);
  // React keeps the one document selectionchange listener it adds per
  // module instance; everything else bravo added goes with it.
  const expected = minus(mounted, { ...bravoListeners, "document:selectionchange": 0 });
  check("unmount: bravo's listener adds and removes balance, but React's selectionchange", same(afterUnmount, expected), { expected, afterUnmount });

  await page.evaluate(() => window.host.remount("bravo"));
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  await page.waitForTimeout(500);
  const second = projectReads(await quiet(page, "bravo", 6500));
  observed("bravo project reads in 6.5 s, after remount", second);
  check("remount: one poller, as before", second >= 2 && second <= 4 && Math.abs(second - first) <= 1, { first, second });
  check("remount: the same listener balance as the first mount", same(await listeners(page), mounted), { mounted, now: await listeners(page) });
  await pane.getByRole("link", { name: "queue", exact: true }).click();
  await hashIs(page, "#/r/7/queue?filter=");
  check("remount: navigation still works", (await pane.locator(".surface-current", { hasText: "queue" }).count()) === 1);
}

// lost answers: a v2 drag whose fetch rejects, once before the move goes
// and once after Ranger has made it, for a state change and a placement.
// the host lets reads through and fails only the move, with a real
// rejected fetch, since an HTTP error alone takes the outcome path. the
// view must show that the outcome is unknown, drop the optimistic
// placement, agree with the checkout once it reloads, never resend the
// move, and leave nothing unhandled.
async function lostAnswers(page) {
  const pane = page.locator("#pane-bravo");
  await page.evaluate(() => (location.hash = "#/r/7?filter="));
  await pane.locator(".v2-card", { hasText: "Lantern beacon one" }).waitFor();
  const errors = [];
  const onError = (err) => errors.push(String(err));
  page.on("pageerror", onError);
  const item = "docs/future/lantern-beacon-two/index.md";
  const view = orderRel;
  const card = (title) => pane.locator(".v2-card", { hasText: title });
  const titles = async (state) => {
    const texts = await lane(pane, state).locator(".v2-card").allTextContents();
    return texts.map((t) => ["Lantern beacon one", "Lantern beacon two", "Lantern without beacon", "Compass rose"].find((n) => t.includes(n)));
  };
  const notice = pane.locator(".notice");
  const unknown = async () => (await notice.count()) === 1 && (await notice.textContent()).includes("not known");
  const sent = (from, suffix) => proxied.slice(from).filter((r) => r.method === "POST" && r.path.endsWith(suffix)).length;
  const asked = async (from, suffix) => (await logSince(page, from)).filter((e) => e.method === "POST" && e.path.endsWith(suffix)).length;
  // a refused port gives the browser's own rejection, as a dropped
  // connection would.
  const offline = () =>
    page.evaluate(() => {
      window.host.failing.bravo = (request, send) => (request.method === "GET" ? send(request) : fetch("http://127.0.0.1:1/", { method: "POST" }));
    });
  const lost = () =>
    page.evaluate(() => {
      window.host.failing.bravo = (request, send) =>
        request.method === "GET" ? send(request) : send(request).then(() => fetch("http://127.0.0.1:1/", { method: "POST" }));
    });
  const dismiss = async () => {
    if (await notice.count()) await notice.click();
  };
  const unhandled = async () => ({ rejections: await page.evaluate(() => window.host.rejections), errors });
  const none = (u) => u.rejections.length === 0 && u.errors.length === 0;
  const settle = async (test) => {
    for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(100)) {
      if (await test()) return true;
    }
    return test();
  };

  // 1. the move never reaches Ranger
  const itemBefore = read(bravo, item);
  const viewBefore = read(bravo, view);
  const pendingBefore = await titles("pending");
  await offline();
  let from = { log: await logLength(page), proxied: proxied.length };
  await drag(page, card("Lantern beacon two"), header(pane, "horizon"));
  check("lost: a state drag whose fetch rejects says the outcome is not known", await settle(unknown), await notice.allTextContents());
  observed("lost: the notice", (await notice.allTextContents()).join(" | "));
  check("lost: the state drag was asked once and never reached Ranger", (await asked(from.log, "/v2/items/lantern-beacon-two/state")) === 1 && sent(from.proxied, "/state") === 0);
  check("lost: the rejected state drag's card is back in its lane", await settle(async () => same(await titles("pending"), pendingBefore)), await titles("pending"));
  check("lost: the checkout is unchanged", read(bravo, item) === itemBefore && read(bravo, view) === viewBefore);
  await dismiss();
  from = { log: await logLength(page), proxied: proxied.length };
  await drag(page, card("Lantern beacon two"), card("Lantern beacon one"), 0.25);
  check("lost: a placement drag whose fetch rejects says the outcome is not known", await settle(unknown), await notice.allTextContents());
  check("lost: the placement was asked once and never reached Ranger", (await asked(from.log, "/v2/order/place")) === 1 && sent(from.proxied, "/place") === 0);
  check("lost: the rejected placement's order is back", await settle(async () => same(await titles("pending"), pendingBefore)), await titles("pending"));
  check("lost: the checkout is still unchanged", read(bravo, item) === itemBefore && read(bravo, view) === viewBefore);
  let u = await unhandled();
  check("lost: a rejected move leaves nothing unhandled", none(u), u);
  await dismiss();

  // 2. the move reaches Ranger and is made, and its answer is lost
  await lost();
  from = { log: await logLength(page), proxied: proxied.length };
  await drag(page, card("Lantern beacon two"), header(pane, "horizon"));
  check("lost: a state drag whose answer is lost says the outcome is not known", await settle(unknown), await notice.allTextContents());
  check("lost: the state change was made", read(bravo, item).includes("state: horizon"));
  check("lost: the state change was sent exactly once", (await asked(from.log, "/v2/items/lantern-beacon-two/state")) === 1 && sent(from.proxied, "/state") === 1);
  check("lost: the view shows the state change", await settle(async () => (await titles("horizon")).includes("Lantern beacon two")), await titles("horizon"));
  await dismiss();
  from = { log: await logLength(page), proxied: proxied.length };
  await drag(page, card("Lantern without beacon"), card("Lantern beacon one"), 0.25);
  check("lost: a placement whose answer is lost says the outcome is not known", await settle(unknown), await notice.allTextContents());
  const order = read(bravo, view).split("\n").filter(Boolean);
  check("lost: the placement was made", order.indexOf("- lantern-without-beacon") < order.indexOf("- lantern-beacon-one"), order);
  check("lost: the placement was sent exactly once", (await asked(from.log, "/v2/order/place")) === 1 && sent(from.proxied, "/place") === 1);
  const filed = order.map((l) => l.slice(2)).filter((s) => ["lantern-beacon-one", "lantern-without-beacon", "compass-rose"].includes(s));
  const shown = async () => (await titles("pending")).map((t) => t.toLowerCase().replaceAll(" ", "-"));
  check("lost: the view agrees with the checkout's order", await settle(async () => same(await shown(), filed)), { shown: await shown(), filed });
  await dismiss();

  // the page is still usable: a drag with the host restored goes through
  await page.evaluate(() => delete window.host.failing.bravo);
  await drag(page, card("Compass rose"), header(pane, "horizon"));
  check("lost: a later drag still works", await until(() => read(bravo, "docs/future/compass-rose/index.md").includes("state: horizon")));
  check("lost: the later drag shows no notice", (await notice.count()) === 0);
  page.off("pageerror", onError);
  u = await unhandled();
  check("lost: a lost answer leaves nothing unhandled either", none(u), u);
}

// ordering: the shared order, dragged in standalone Ranger on echo. each
// step writes echo's files, reloads, drags, and compares the files with
// exact bytes. the first step starts with no order file, as a new project
// does.
async function ordering(page) {
  const surfaces = {
    roadmap: {
      url: `${ranger}/p/echo`,
      item: (slug) => page.locator(".v2-card", { hasText: `Item ${slug}` }),
      header: (state) => page.locator(".lane h2", { hasText: state }),
      lane: async (state) => slugs(await lane(page, state).locator(".v2-card").allTextContents()),
    },
    queue: {
      url: `${ranger}/p/echo/queue`,
      item: (slug) => page.locator("tr.queue-row", { hasText: `Item ${slug}` }),
      header: (state) => page.locator("tr.table-lane th", { hasText: state }),
      lane: async (state) =>
        slugs(await page.locator("tbody", { has: page.locator(".table-lane", { hasText: state }) }).locator("tr.queue-row").allTextContents()),
    },
  };
  const slugs = (texts) => texts.map((t) => names4.find((slug) => t.includes(`Item ${slug}`)));
  const order = () => (fs.existsSync(path.join(echo, orderRel)) ? read(echo, orderRel) : null);
  const list = (...slugs) => slugs.map((s) => `- ${s}\n`).join("");
  const setup = async (view, ranks, states = {}) => {
    for (const slug of names4) fs.writeFileSync(path.join(echo, itemRel(slug)), ordered(slug, states[slug] ?? "pending"));
    if (ranks === null) fs.rmSync(path.join(echo, orderRel), { force: true });
    else fs.writeFileSync(path.join(echo, orderRel), ranks);
    await open(view);
  };
  const open = async (view) => {
    await page.goto(view.url);
    await view.item("alpha").waitFor();
  };
  const posts = [];
  const onRequest = (r) => {
    if (r.method() === "POST") posts.push({ path: new URL(r.url()).pathname, body: r.postDataJSON() });
  };
  page.on("request", onRequest);
  // wide enough for the board's five lanes, so nothing scrolls sideways
  // under a drag until the last step asks for it.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1700, height: size.height });
  const marks = () => page.locator(".drop-before, .drop-after").count();
  // both reloads and reads each view's Pending from the files.
  const both = async () => {
    const seen = [];
    for (const view of [surfaces.roadmap, surfaces.queue]) {
      await open(view);
      seen.push((await view.lane("pending")).join(" "));
    }
    return seen;
  };
  const reads = async (...want) => {
    const seen = await both();
    return [seen.every((lane) => lane === want.join(" ")), seen];
  };
  const asChanged = (slug, state) => {
    const today = spawnSync("date", ["+%F"], { encoding: "utf8" }).stdout.trim();
    return ordered(slug, state).replace(`since: ${created}`, `since: ${today}`);
  };

  // no order file: a capture moved by the CLI shows in both views, and the
  // first drag ranks only what it needs.
  const stated = spawnSync(bin, ["state", "delta", "pending"], { cwd: echo, env: serveEnv, encoding: "utf8" });
  check("order: ranger state moves the capture and creates no order file", stated.status === 0 && order() === null, stated.stderr);
  check("order: the capture is in Pending in both views", ...(await reads("alpha", "bravo", "charlie", "delta")));
  await open(surfaces.roadmap);
  check("order: the board says no order file is written", (await page.locator(".order-status").textContent()).includes("not written yet"));
  await drag(page, surfaces.roadmap.item("delta"), surfaces.roadmap.item("charlie"), 0.25);
  check("order: the first drag before charlie ranks alpha, bravo and delta", await until(() => order() === list("alpha", "bravo", "delta")), order());
  check("order: the drop reads the same in both views", ...(await reads("alpha", "bravo", "delta", "charlie")));
  fs.writeFileSync(path.join(echo, itemRel("delta")), ordered("delta", "inbox"));
  check("order: moving delta back by hand leaves the rest in place", ...(await reads("alpha", "bravo", "charlie")));
  check("order: and the order file as it was", order() === list("alpha", "bravo", "delta"), order());

  for (const [name, view] of Object.entries(surfaces)) {
    // the first drag, after alpha
    await setup(view, null);
    await drag(page, view.item("delta"), view.item("alpha"), 0.75);
    check(`order, ${name}: the first drag after alpha ranks alpha and delta`, await until(() => order() === list("alpha", "delta")), order());

    // the edge follows the pointer across the middle of one item, and the
    // drop takes the edge last shown
    const ranks = list("alpha", "bravo", "charlie", "delta");
    await setup(view, ranks);
    await pick(page, view.item("delta"));
    await over(page, view.item("bravo"), 0.2);
    const upper = await view.item("bravo").getAttribute("class");
    await over(page, view.item("bravo"), 0.8);
    const lower = await view.item("bravo").getAttribute("class");
    await shot(page, `order-${name}-after`);
    check(`order, ${name}: the line flips sides within one item`, upper.includes("drop-before") && lower.includes("drop-after") && (await marks()) === 1, { upper, lower });
    await release(page);
    check(`order, ${name}: the drop lands on the last side shown`, await until(() => order() === list("alpha", "bravo", "delta", "charlie")), order());
    check(`order, ${name}: the line clears after the drop`, (await marks()) === 0);
    check(`order, ${name}: the drop reads the same in both views`, ...(await reads("alpha", "bravo", "delta", "charlie")));

    // the slate mark has to show, not only be asked for: the dragged card is
    // as large as the one it is over. on an uncommitted item it changes
    // edges and the red mark stays on the left.
    await setup(view, ranks);
    const changed = view.item("bravo");
    const cleanHeight = (await changed.boundingBox()).height;
    fs.appendFileSync(path.join(echo, itemRel("bravo")), "\nUncommitted.\n");
    await open(view);
    await changed.and(page.locator(".card-dirty, .row-dirty")).waitFor();
    const dirtyHeight = (await changed.boundingBox()).height;
    check(`order, ${name}: the Git mark takes no extra space`, cleanHeight === dirtyHeight && (await changed.locator(".git-mark").count()) === 0, { cleanHeight, dirtyHeight });
    check(`order, ${name}: the title attribute gives the Git status`, (await changed.getAttribute("title")) === "Git: unstaged");
    await pick(page, view.item("delta"));
    for (const [side, down, clear] of [["top", 0.2, 0.85], ["bottom", 0.8, 0.15]]) {
      await over(page, view.item("bravo"), down);
      const seen = await edges(page, view.item("bravo"), clear);
      const other = side === "top" ? "bottom" : "top";
      check(`order, ${name}: the slate mark shows on the ${side} edge, over the dragged card`, near(seen[side], slate) && !near(seen[other], slate), seen);
      check(`order, ${name}: with the red mark still on the left`, near(seen.left, [220, 38, 38]), seen);
      await shot(page, `order-${name}-dirty-${side}`);
    }
    await over(page, view.header("pending"));
    await release(page);
    check(`order, ${name}: a drag brought back to its own lane writes nothing`, order() === ranks, order());

    // over an item in another populated lane, then onto the lane itself:
    // below the cards on the board, the header in the queue
    const states = { alpha: "horizon", charlie: "horizon" };
    await setup(view, ranks, states);
    const settle = async (state) => {
      if (name === "queue") return over(page, view.header(state));
      const last = await lane(page, state).locator(".v2-card").last().boundingBox();
      const box = await lane(page, state).boundingBox();
      await page.mouse.move(box.x + box.width / 2, (last.y + last.height + box.y + box.height) / 2, { steps: 8 });
      await page.waitForTimeout(150);
    };
    posts.length = 0;
    await pick(page, view.item("bravo"));
    await over(page, view.item("charlie"), 0.25);
    const crossed = await marks();
    await settle("horizon");
    const cleared = await marks();
    await release(page);
    check(`order, ${name}: leaving an item for its lane clears the line`, crossed === 1 && cleared === 0, { crossed, cleared });
    check(`order, ${name}: the lane drop changes state and since alone`, await until(() => read(echo, itemRel("bravo")) === asChanged("bravo", "horizon")), read(echo, itemRel("bravo")));
    check(`order, ${name}: and leaves the order file as it was`, order() === ranks, order());
    check(`order, ${name}: with one request and no neighbor`, posts.length === 1 && posts[0].path.endsWith("/items/bravo/state") && !("place" in posts[0].body), posts);
    await open(view);
    check(`order, ${name}: bravo keeps its rank in the new lane`, same(await view.lane("horizon"), ["alpha", "bravo", "charlie"]), await view.lane("horizon"));

    // the same within the original lane asks for nothing
    await setup(view, ranks, states);
    posts.length = 0;
    await pick(page, view.item("bravo"));
    await over(page, view.item("delta"), 0.75);
    await settle("pending");
    await release(page);
    await page.waitForTimeout(400);
    check(`order, ${name}: a drop on its own lane sends no request`, posts.length === 0 && order() === ranks, posts);

    // beside the neighbor it already has, the request goes and nothing is
    // written
    await setup(view, ranks);
    const before = status(echo);
    await drag(page, view.item("bravo"), view.item("charlie"), 0.25);
    await page.waitForTimeout(400);
    check(`order, ${name}: a drop in place is sent and writes nothing`, posts.length === 1 && posts[0].path.endsWith("/v2/order/place") && order() === ranks && status(echo) === before, posts);

    // an item dropped against one in another lane takes that place
    await setup(view, "- delta # mine\n- charlie\n", { delta: "inbox", charlie: "building" });
    await drag(page, view.item("delta"), view.item("charlie"), 0.75);
    check(`order, ${name}: a drop in Building changes the state and the rank`, await until(() => order() === "- charlie\n- delta # mine\n"), order());
    check(`order, ${name}: with the state written`, read(echo, itemRel("delta")) === asChanged("delta", "building"));

    // an empty lane takes a drop
    await setup(view, ranks);
    await drag(page, view.item("alpha"), view.header("evaluating"));
    check(`order, ${name}: an empty lane takes a drop`, await until(() => read(echo, itemRel("alpha")) === asChanged("alpha", "evaluating")) && order() === ranks);

    // filtered: bravo is hidden, and a drop beside what shows still lands
    // where the whole lane puts it
    const hide = async (expression, ...want) => {
      await filterBox(page).fill(expression);
      await filteredTo(page, want);
    };
    const pending = () => view.lane("pending");
    for (const [start, before, after] of [
      [ranks, list("alpha", "bravo", "delta", "charlie"), list("alpha", "delta", "bravo", "charlie")],
      [null, list("alpha", "bravo", "delta"), list("alpha", "delta")],
    ]) {
      const from = start === null ? "with no order file" : "ranked";
      await setup(view, start);
      await hide("-bravo", "alpha", "charlie", "delta");
      await pick(page, view.item("delta"));
      await over(page, view.item("charlie"), 0.8);
      const under = await view.item("charlie").getAttribute("class");
      await over(page, view.item("charlie"), 0.2);
      const above = await view.item("charlie").getAttribute("class");
      if (start) await shot(page, `order-${name}-filtered`);
      await release(page);
      check(`filtered, ${name}, ${from}: the mark follows the pointer to charlie's top edge`, under.includes("drop-after") && above.includes("drop-before") && (await marks()) === 0, { under, above });
      check(`filtered, ${name}, ${from}: a drop before charlie`, await until(() => order() === before), order());
      check(`filtered, ${name}, ${from}: the view stays filtered`, (await filterBox(page).inputValue()) === "-bravo" && (await until(async () => same(await pending(), ["alpha", "delta", "charlie"]))), await pending());
      check(`filtered, ${name}, ${from}: and unfiltered both views agree`, ...(await reads("alpha", "bravo", "delta", "charlie")));

      await setup(view, start);
      await hide("-bravo", "alpha", "charlie", "delta");
      await drag(page, view.item("delta"), view.item("alpha"), 0.75);
      check(`filtered, ${name}, ${from}: a drop after alpha is another place`, await until(() => order() === after), order());
      check(`filtered, ${name}, ${from}: and unfiltered both views agree on it`, ...(await reads("alpha", "delta", "bravo", "charlie")));
    }

    // an order the filter hides: nothing moves in view, and bravo is passed
    await setup(view, list("alpha", "bravo", "charlie"), { delta: "inbox" });
    await hide("state:pending -bravo", "alpha", "charlie");
    await drag(page, view.item("charlie"), view.item("alpha"), 0.75);
    check(`filtered, ${name}: a drop that moves nothing in view still ranks`, await until(() => order() === list("alpha", "charlie", "bravo")), order());
    check(`filtered, ${name}: with the view as it was`, same(await pending(), ["alpha", "charlie"]), await pending());
    const stamp = fs.statSync(path.join(echo, orderRel)).mtimeMs;
    posts.length = 0;
    await drag(page, view.item("charlie"), view.item("alpha"), 0.75);
    await page.waitForTimeout(400);
    check(`filtered, ${name}: the same drop again leaves the file untouched`, posts.length === 1 && order() === list("alpha", "charlie", "bravo") && fs.statSync(path.join(echo, orderRel)).mtimeMs === stamp, posts);
    check(`filtered, ${name}: and unfiltered both views agree on that`, ...(await reads("alpha", "charlie", "bravo")));

    // onto another lane, with some of its items hidden and then all of them
    for (const [expression, ...want] of [["-bravo", "alpha", "charlie", "delta"], ["-alpha -bravo", "charlie", "delta"]]) {
      await setup(view, ranks, { alpha: "horizon", bravo: "horizon" });
      await hide(expression, ...want);
      posts.length = 0;
      await pick(page, view.item("delta"));
      if (want.includes("alpha")) await settle("horizon");
      else await over(page, view.header("horizon"));
      await release(page);
      check(`filtered, ${name}, ${expression}: a drop on the lane changes the state alone`, await until(() => read(echo, itemRel("delta")) === asChanged("delta", "horizon")) && posts.length === 1 && !("place" in posts[0].body), posts);
      check(`filtered, ${name}, ${expression}: and leaves the order file as it was`, order() === ranks, order());
      await filteredTo(page, want);
      await page.getByRole("button", { name: "clear" }).click();
      await filteredTo(page, names4);
      check(`filtered, ${name}, ${expression}: clearing shows delta in its rank`, same(await view.lane("horizon"), ["alpha", "bravo", "delta"]), await view.lane("horizon"));
    }

    // a filter the moved item no longer matches lets it go
    await setup(view, ranks, { alpha: "horizon" });
    await hide("state:pending", "bravo", "charlie", "delta");
    await drag(page, view.item("charlie"), view.header("horizon"));
    await filteredTo(page, ["bravo", "delta"]);
    check(`filtered, ${name}: an item moved out of the filter's state leaves the view`, read(echo, itemRel("charlie")) === asChanged("charlie", "horizon") && order() === ranks, order());

    // a read that was on its way when the move was made says nothing
    await setup(view, ranks, { alpha: "horizon" });
    await hide("-bravo", "alpha", "charlie", "delta");
    let letGo;
    const gate = new Promise((resolve) => (letGo = resolve));
    let holding = false;
    await page.route("**/v2/project?*", async (route) => {
      if (holding) return route.continue();
      holding = true;
      const old = await route.fetch();
      await gate;
      await route.fulfill({ response: old });
    });
    check(`filtered, ${name}: a poll is held`, await until(() => holding));
    await drag(page, view.item("charlie"), view.header("horizon"));
    await until(async () => same(await view.lane("horizon"), ["alpha", "charlie"]));
    letGo();
    await page.waitForTimeout(400);
    check(`filtered, ${name}: a read from before the move does not undo it`, same(await view.lane("horizon"), ["alpha", "charlie"]) && same(await pending(), ["delta"]), [await view.lane("horizon"), await pending()]);
    await page.unrouteAll({ behavior: "wait" });

    // duplicates: the moved item's go, another's stay
    for (const [dup, want] of [
      [list("alpha", "delta", "bravo", "delta", "charlie"), list("alpha", "bravo", "charlie", "delta")],
      [list("alpha", "delta", "bravo", "bravo", "charlie"), list("alpha", "bravo", "bravo", "charlie", "delta")],
    ]) {
      await setup(view, dup);
      await drag(page, view.item("delta"), view.item("charlie"), 0.75);
      check(`order, ${name}: duplicates, ${dup.trim().replaceAll("\n", " ")}`, await until(() => order() === want), order());
      check(`order, ${name}: and both views agree`, ...(await reads("alpha", "bravo", "charlie", "delta")));
    }

    // an unreadable order: reported, by date, state alone still works
    await setup(view, "- [broken\n");
    check(`order, ${name}: an unreadable order is named and the lane runs by date`, (await page.locator(".order-error").count()) === 1 && same(await view.lane("pending"), names4));
    await drag(page, view.item("delta"), view.item("alpha"), 0.25);
    await page.locator(".notice", { hasText: "order.yaml cannot be read" }).waitFor();
    check(`order, ${name}: a placement is refused by name and writes nothing`, order() === "- [broken\n" && read(echo, itemRel("delta")) === ordered("delta", "pending"));
    await page.locator(".notice").click();
    await drag(page, view.item("delta"), view.header("horizon"));
    check(`order, ${name}: a state change alone still goes through`, await until(() => read(echo, itemRel("delta")) === asChanged("delta", "horizon")));
  }

  // a card scrolled up behind its lane's header is not under a pointer on
  // that header
  await setup(surfaces.roadmap, list(...names4), { delta: "horizon" });
  await page.setViewportSize({ width: 1700, height: 272 });
  await lane(page, "pending").locator(".cards").evaluate((el) => (el.scrollTop = 60));
  const scrolled = await lane(page, "pending").locator(".cards").evaluate((el) => el.scrollTop);
  await pick(page, surfaces.roadmap.item("delta"));
  await over(page, surfaces.roadmap.header("pending"));
  check("order: a header over scrolled cards is the lane, not the card behind it", scrolled > 20 && (await marks()) === 0, { scrolled, marks: await marks() });
  await release(page);
  check("order: and a drop there leaves the order alone", await until(() => read(echo, itemRel("delta")) === asChanged("delta", "pending")) && order() === list(...names4), order());

  // a pointer held on the lane's own edge, off every card, still scrolls it
  await setup(surfaces.roadmap, list(...names4));
  const cards = lane(page, "pending").locator(".cards");
  await cards.evaluate((el) => (el.scrollTop = 0));
  await pick(page, surfaces.roadmap.item("alpha"));
  const edge = await lane(page, "pending").boundingBox();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height - 3, { steps: 15 });
  const bottomed = await until(() => cards.evaluate((el) => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1), 3000);
  check("order: a lane scrolls under a pointer held on its own edge", bottomed && (await marks()) === 0, { top: await cards.evaluate((el) => el.scrollTop), marks: await marks() });
  await release(page);
  check("order: and a drop there writes nothing", order() === list(...names4), order());
  await page.setViewportSize(size);

  // in a window too narrow for the lanes the board scrolls under a still
  // pointer. the drop goes where the line was when it was let go.
  await setup(surfaces.roadmap, list(...names4), { bravo: "building", charlie: "evaluating" });
  const board = page.locator(".board");
  await pick(page, surfaces.roadmap.item("delta"));
  const first = await surfaces.roadmap.item("bravo").boundingBox();
  await page.mouse.move(size.width - 60, first.y + first.height * 0.75, { steps: 15 });
  let left = -1;
  await until(async () => {
    const now = await board.evaluate((el) => el.scrollLeft);
    const still = now > 0 && now === left;
    left = now;
    return still;
  });
  const held = await page.locator(".drop-before, .drop-after").evaluateAll((els) => els.map((el) => `${el.className} ${el.textContent}`));
  await release(page);
  check("order: a board scrolled under a still pointer marks the item now there", left > 0 && held.length === 1 && held[0].includes("drop-after") && held[0].includes("Item charlie"), { left, held });
  check("order: and the drop goes there", await until(() => read(echo, itemRel("delta")) === asChanged("delta", "evaluating")) && order() === list(...names4), order());
  page.off("request", onRequest);
}

// filtering: the views' filter on foxtrot in standalone Ranger, against the
// same expression in the CLI, then the ways in and out of a filtered view.
async function filtering(page) {
  const url = (view, expression) => `${ranger}/p/foxtrot${view === "queue" ? "/queue" : ""}${expression === undefined ? "" : `?${new URLSearchParams({ filter: expression })}`}`;
  const box = filterBox(page);
  const diagnostic = page.locator(".view-filter-error");
  const everything = [...captures, "playback", "cursor-drift", "device-audio", "beacon"];
  const inboxCount = (view) => page.locator(view === "queue" ? "tr.table-lane th" : ".lane h2", { hasText: "inbox" });
  const filterIn = () => new URL(page.url()).searchParams.get("filter");

  for (const view of ["roadmap", "queue"]) {
    await page.goto(url(view));
    await filteredTo(page, everything);
    for (const [expression, ...want] of [
      ["device audio", "device-audio"],
      ['"goes quiet"', "capture-1"],
      ['"audio device"'],
      ["tag:story -tag:spike", "device-audio"],
      ['"OR"', "playback", "cursor-drift"],
      ["alpha OR beta", "capture-1", "playback"],
      ["state:inbox OR (tag:epic AND -tag:spike)", ...captures],
      ["tag:epic OR tag:story has:design", "playback", "device-audio"],
      ["no:tag -state:inbox"],
      ["has:milestone", "playback"],
      ['source:"journal (May)" subsystem:viewer', "cursor-drift"],
      ["has:design", "device-audio"],
      ["has:plan", "device-audio", "beacon"],
      ["has:flags", "cursor-drift"],
      ["is:ready", "device-audio"],
      ["is:awaiting-acceptance", "beacon"],
      ["has:curation", "beacon"],
      ["no:curation has:plan", "device-audio"],
      ["tag:nonsense"],
    ]) {
      await box.fill(expression);
      const seen = await until(async () => same((await listed(page)).sort(), [...want].sort()));
      const cli = asked(foxtrot, view, expression);
      check(`filter, ${view}: ${expression}`, seen && cli.ok && same(await listed(page), cli.slugs), { browser: await listed(page), cli: cli.slugs, want });
    }
    check(`filter, ${view}: no match is not an error`, (await diagnostic.count()) === 0 && (await page.locator(".view-filter .count").textContent()) === `0 of ${everything.length}`);

    for (const expression of ["audio (device", "tag:", 'say "hi', "kindly:epic", "is:done"]) {
      await box.fill(expression);
      await diagnostic.waitFor();
      const cli = asked(foxtrot, view, expression);
      const said = () => diagnostic.textContent();
      const agrees = await until(async () => cli.error.includes(await said()));
      check(`filter, ${view}: ${expression} is explained as the CLI does`, agrees && !cli.ok, { browser: await said(), cli: cli.error });
      check(`filter, ${view}: and stays put, with nothing shown for it`, (await box.inputValue()) === expression && (await listed(page)).length === 0 && (await inboxCount(view).count()) === 1);
    }
    await shot(page, `filter-${view}-error`);

    await box.fill("-state:inbox");
    await filteredTo(page, everything.filter((s) => !captures.includes(s)));
    const waiting = () => inboxCount(view).textContent();
    check(`filter, ${view}: an Inbox filtered out still counts its captures`, (await waiting()) === "inbox 0 of 5", await waiting());
    await shot(page, `filter-${view}-inbox`);
    await page.getByRole("button", { name: "clear" }).click();
    await filteredTo(page, everything);
    check(`filter, ${view}: clearing brings all five back and says so in the address`, (await waiting()) === "inbox 5" && filterIn() === "", await waiting());
  }

  for (const view of ["roadmap", "queue"]) {
    await page.goto(url(view));
    await midTerm(page, page, view, everything, "tag:strategic");
  }

  // typing: completion takes a term only when one is picked, one Back undoes
  // the whole edit, and metadata adds to what is there
  await page.goto(url("roadmap"));
  await box.click();
  await box.pressSequentially("lantern tag:st", { delay: 15 });
  await page.getByRole("option", { name: "tag:story" }).waitFor();
  await shot(page, "filter-completion");
  await box.press("ArrowDown");
  await box.press("Enter");
  check("filter: completion finishes the word", (await box.inputValue()) === "lantern tag:story ", await box.inputValue());
  await box.pressSequentially("-tag:sp");
  await box.press("Enter");
  check("filter: Enter with nothing picked changes nothing", (await box.inputValue()) === "lantern tag:story -tag:sp", await box.inputValue());
  await page.goBack();
  await filteredTo(page, everything);
  check("filter: one Back undoes one continuous edit", filterIn() === "" && (await box.inputValue()) === "");
  await box.fill("playback OR lantern");
  await filteredTo(page, ["playback", "device-audio", "beacon"]);
  await page.locator(".v2-card", { hasText: "Beacon" }).locator(".tag-click", { hasText: "spike" }).click();
  await filteredTo(page, ["playback", "beacon"]);
  check("filter: a clicked tag narrows all of an OR", (await box.inputValue()) === "(playback OR lantern) tag:spike", await box.inputValue());
  await page.locator(".v2-card", { hasText: "Playback" }).locator(".tag-click", { hasText: "epic" }).click({ modifiers: ["Alt"] });
  await filteredTo(page, ["beacon"]);
  check("filter: an alt-click excludes, and neither opens the item", (await box.inputValue()) === "(playback OR lantern) tag:spike -tag:epic" && !page.url().includes("/i/"));
  await page.goBack();
  await filteredTo(page, ["playback", "beacon"]);

  // each view keeps its filter while the project is open; an address wins
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(page, everything);
  await box.fill("spike OR tag:epic OR tag:defect");
  await filteredTo(page, ["playback", "cursor-drift"]);
  await page.getByRole("link", { name: "roadmap", exact: true }).click();
  await filteredTo(page, ["playback", "beacon"]);
  await page.getByRole("link", { name: "flags", exact: false }).first().click();
  await page.waitForURL(`${ranger}/p/foxtrot/flags`);
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(page, ["playback", "cursor-drift"]);
  check("filter: switching views keeps both", (await box.inputValue()) === "spike OR tag:epic OR tag:defect");

  // an item, a link from it, and Back twice
  await page.getByRole("link", { name: "Playback" }).click();
  await page.locator(".item-title-row h2", { hasText: "Playback" }).waitFor();
  await page.getByRole("link", { name: "the cursor" }).click();
  await page.locator(".item-title-row h2", { hasText: "Cursor drift" }).waitFor();
  await page.goBack();
  await page.goBack();
  await filteredTo(page, ["playback", "cursor-drift"]);
  check("filter: an item, a link and Back return to the filter", filterIn() === "spike OR tag:epic OR tag:defect");
  await page.goto(url("queue", "tag:story"));
  await filteredTo(page, ["device-audio", "beacon"]);
  check("filter: a direct address opens on its own filter", (await box.inputValue()) === "tag:story");

  // Save goes back by the address the item's history entry carries, not by
  // history itself. it takes an item out of the filter whether the view
  // opened it or a link from another item did
  await page.goto(url("roadmap", "say OR beta"));
  await filteredTo(page, ["playback", "cursor-drift"]);
  await page.locator(".v2-card", { hasText: "Playback" }).locator(".card-link").click();
  await page.getByRole("link", { name: "the cursor" }).click();
  await page.locator(".item-title-row h2", { hasText: "Cursor drift" }).waitFor();
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.locator("#editor-body").fill("It drifts.");
  await page.getByRole("button", { name: "save", exact: true }).click();
  await page.waitForURL(url("roadmap", "say OR beta"));
  await filteredTo(page, ["playback"]);
  check(
    "filter: saving a linked item returns to the filter it all started from, with fresh results",
    (await box.inputValue()) === "say OR beta" && (await page.locator(".view-filter .count").textContent()) === `1 of ${everything.length}` && read(foxtrot, itemRel("cursor-drift")).includes("It drifts."),
  );
  await page.goto(url("roadmap", "lantern"));
  await filteredTo(page, ["device-audio", "beacon"]);
  await page.locator(".v2-card", { hasText: "Device audio" }).locator(".card-link").click();
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.locator("#editor-body").fill("No light in this story now.");
  await page.getByRole("button", { name: "save", exact: true }).click();
  await page.waitForURL(url("roadmap", "lantern"));
  await filteredTo(page, ["beacon"]);
  check("filter: a saved item that no longer matches is gone on return", (await box.inputValue()) === "lantern");
  await page.locator(".v2-card", { hasText: "Beacon" }).locator(".card-link").click();
  await page.getByRole("button", { name: "delete item", exact: true }).click();
  await page.locator(".delete-button").click();
  await page.waitForURL(url("roadmap", "lantern"));
  await filteredTo(page, []);
  await until(async () => (await page.locator(".view-filter .count").textContent()) === `0 of ${everything.length - 1}`);
  check("filter: Delete returns to the filter with fresh counts", !fs.existsSync(path.join(foxtrot, "docs/future/beacon")) && (await page.locator(".view-filter .count").textContent()) === `0 of ${everything.length - 1}`);

  // an answer to text already replaced says nothing, however late it lands
  const slow = [];
  await page.route("**/v2/project?*", async (route) => {
    const filter = new URL(route.request().url()).searchParams.get("filter");
    if (filter === "capture") {
      const old = await route.fetch();
      await page.waitForTimeout(700);
      slow.push(filter);
      return route.fulfill({ response: old });
    }
    return route.continue();
  });
  await box.fill("capture");
  await page.waitForTimeout(100);
  await box.fill("playback");
  await filteredTo(page, ["playback"]);
  await until(() => slow.length > 0);
  await page.waitForTimeout(200);
  check("filter: a late answer to earlier text is ignored", same(await listed(page), ["playback"]) && (await box.inputValue()) === "playback", await listed(page));
  await page.unrouteAll({ behavior: "wait" });
  await box.fill("");
  await box.pressSequentially("tag:defect OR tag:strategic", { delay: 5 });
  await filteredTo(page, ["playback", "cursor-drift"]);
  check("filter: rapid typing loses no letters", (await box.inputValue()) === "tag:defect OR tag:strategic" && filterIn() === "tag:defect OR tag:strategic");

  check("filter: the old searches file is left as it was", read(foxtrot, searchesRel) === oldSearches);
  check("filter: filtering wrote nothing else", same(status(foxtrot).split("\n").filter((l) => !l.includes("/beacon/")), [" M docs/future/cursor-drift/index.md", " M docs/future/device-audio/index.md"]), status(foxtrot));
}

// reading: juliet's items in standalone Ranger. links and stages open the
// document they name, a punchlist is clicked against the file's bytes, and
// requests and flags open without a drag or a move to the item.
async function reading(page) {
  const at = (slug, doc = "") => `${ranger}/p/juliet/i/${slug}${doc}`;
  const title = (text) => page.locator(".item-title-row h2", { hasText: text }).waitFor();
  const show = (view, ...args) => spawnSync(bin, [view, ...args], { cwd: juliet, env: serveEnv, encoding: "utf8" }).stdout;
  const card = (text) => page.locator(".v2-card", { hasText: text });
  const facts = page.locator(".item-facts");
  const links = page.locator(".link-row");

  // a sibling the filter hides, linked twice
  await page.goto(`${ranger}/p/juliet?filter=harbor+state%3Abuilding`);
  await filteredTo(page, ["harbor"]);
  await card("Harbor").locator(".card-link").click();
  await title("Harbor");
  const out = await links.first().innerText();
  check("reading: a sibling linked twice is listed once, with its lane", out.split("Buoy").length === 2 && /Buoy\s+pending/.test(out) && /gone\s+not there/.test(out), out);
  await page.getByRole("link", { name: "same buoy" }).click();
  await title("Buoy");
  const back = await links.first().innerText();
  check("reading: and the sibling lists the backlink with its lane", /linked from\s+Harbor\s+building/.test(back), back);
  await page.goBack();
  await title("Harbor");
  await page.getByRole("link", { name: "the charts" }).click();
  await page.getByText("Draw them.").waitFor();
  check("reading: a link to another item's stage opens that stage", page.url() === at("survey", "#stage-charts"));
  await page.goBack();
  await title("Harbor");
  await page.goBack();
  await filteredTo(page, ["harbor"]);
  check("reading: Back returns to the filter", page.url().endsWith("?filter=harbor+state%3Abuilding"));

  // the plan's documents, by address and by link
  await page.goto(at("survey", "#stage-charts"));
  await page.getByText("Draw them.").waitFor();
  check("reading: a stage's address opens on it", (await page.locator(".stage-row.surface-current").innerText()).includes("Charts") && (await page.locator(".item-tabs .surface-current").textContent()) === "plan");
  const stageHead = await page.locator(".stage-head").innerText();
  check("reading: the stage's verdict and status are apart", stageHead.includes("terminus: not_clean abc123") && stageHead.includes("built"), stageHead);
  await shot(page, "reading-stage");
  await page.getByRole("link", { name: "the terms" }).click();
  await page.getByText("The shared words.").waitFor();
  check("reading: ../plan.md#terms opens the shared plan", page.url() === at("survey", "#plan"));
  await page.getByRole("link", { name: "overview", exact: true }).click();
  await page.getByText("See the soundings").waitFor();
  check("reading: the overview has an address without a document", page.url() === at("survey"));
  await page.goto(at("loose"));
  await page.locator(".needs-block").getByRole("link", { name: "stray" }).click();
  await page.getByText("A stage nobody listed.").waitFor();
  check("reading: a request opens an unlisted stage with no plan.md", (await page.locator(".stage-head").innerText()).includes("Keep this?") && (await page.locator(".stage-row").innerText()).includes("not in the plan"));

  // the punchlist: three tasks, of six lines that look like one
  const rel = itemRel("punchlist");
  const boxes = page.locator(".item-body input[type=checkbox]:enabled");
  await page.goto(at("punchlist"));
  await title("Punchlist");
  await shot(page, "reading-punchlist");
  check("reading: only the prompt's own tasks can be pressed, and they are what is counted", (await boxes.count()) === 3 && (await facts.innerText()).includes("3 open of 3"), await facts.innerText());
  // crossed is the file with the nth marker checked.
  const crossed = (text, n) => {
    let seen = -1;
    return text.replace(/\[ \]/g, (mark) => (++seen === n ? "[x]" : mark));
  };
  await boxes.nth(1).click();
  const second = crossed(punchlist, 2);
  check("reading: the second of two alike changes one byte of its own line", await until(() => read(juliet, rel) === second), read(juliet, rel));
  await until(async () => (await facts.innerText()).includes("2 open of 3"));
  check("reading: and stays on the item", (await facts.innerText()).includes("2 open of 3") && page.url() === at("punchlist"));
  await boxes.nth(2).click();
  const third = crossed(second, 2);
  check("reading: the nested task changes its own", await until(() => read(juliet, rel) === third), read(juliet, rel));
  await until(async () => (await facts.innerText()).includes("1 open of 3"));
  const moved = third.replace("Two alike.", "A line above.\r\n\r\nTwo alike.");
  await page.route("**/v2/items/punchlist", (route) => route.abort());
  fs.writeFileSync(path.join(juliet, rel), moved);
  const refusal = page.waitForResponse((res) => res.url().endsWith("/task"));
  await boxes.first().click();
  check("reading: a click on a page the file has left behind is refused", (await refusal).status() === 409 && read(juliet, rel) === moved);
  await page.locator(".notice").waitFor();
  await shot(page, "reading-conflict");
  await page.unrouteAll({ behavior: "wait" });
  await page.locator(".notice").click();
  await page.getByText("A line above.").waitFor();
  await page.waitForTimeout(500);
  check("reading: and is not sent again", read(juliet, rel) === moved);
  await boxes.first().click();
  check("reading: the last task", await until(() => read(juliet, rel) === crossed(moved, 1)), read(juliet, rel));
  await until(async () => (await facts.innerText()).includes("0 open of 3"));
  check("reading: finishing the list leaves the item in its lane", (await facts.innerText()).includes("building") && read(juliet, rel).includes("state: building\r\n"));

  // a bare CR starts a line for the page and not for the server, so neither
  // offers a task
  fs.writeFileSync(path.join(juliet, rel), "---\ntitle: Punchlist\nstate: building\n---\n\n- [ ] first\r- [ ] second\n- [ ] third\n");
  await page.getByText("second").waitFor();
  check("reading: a task after a bare CR cannot be pressed in another's place", (await boxes.count()) === 0 && (await page.locator("li.task-list-item").count()) === 3);

  // progress and requests are the same in any lane
  const progressOf = (text) => card(text).locator(".card-fields > .item-link").innerText();
  for (const state of ["building", "evaluating"]) {
    fs.writeFileSync(path.join(juliet, itemRel("survey")), surveyIndex(state));
    await page.goto(`${ranger}/p/juliet?filter=`);
    await lane(page, state).locator(".v2-card", { hasText: "Survey" }).waitFor();
    const survey = card("Survey");
    check(`reading: ${state} shows the plan and its requests`, (await progressOf("Survey")) === "stage 2 of 2, built" && (await survey.locator("summary").textContent()) === "2 requests", await survey.innerText());
    const cli = show("roadmap", "--filter", "survey");
    check(`reading: and the CLI in ${state}`, cli.includes("stage 2 of 2") && cli.includes("Which harbor first?") && cli.includes("not_clean abc123"), cli);
  }
  const survey = card("Survey");
  await survey.locator("summary").click();
  await survey.getByText("Which harbor first?").waitFor();
  check("reading: the requests open on the card, and the item stays shut", page.url() === `${ranger}/p/juliet?filter=`);
  await card("Harbor").locator("summary", { hasText: "missing-link" }).click();
  await card("Harbor").getByText("links to gone, which is not there").waitFor();
  check("reading: a flag opens on its reason", page.url() === `${ranger}/p/juliet?filter=`);
  await shot(page, "reading-cards");
  const label = await survey.locator("summary").boundingBox();
  await page.mouse.move(label.x + 5, label.y + 5);
  await page.mouse.down();
  await page.mouse.move(label.x + 60, label.y + 60, { steps: 8 });
  check("reading: a press on them starts no drag", (await page.locator(".card-overlay").count()) === 0);
  await page.mouse.up();
  check("reading: the open requests hold across a poll", await page.waitForTimeout(2500).then(() => survey.getByText("Which harbor first?").isVisible()));
  await survey.getByRole("link", { name: "charts" }).click();
  await page.getByText("Draw them.").waitFor();
  check("reading: a card's request opens the stage that asks", page.url() === at("survey", "#stage-charts"));
  await page.goBack();
  await survey.getByRole("link", { name: "stage 2 of 2" }).click();
  await page.getByText("Draw them.").waitFor();
  check("reading: and so does its current stage", page.url() === at("survey", "#stage-charts"));

  // acceptance on disk takes its own request with it
  fs.writeFileSync(path.join(juliet, "docs/future/survey/stages/charts.md"), chartStage("accepted: 2026-12-03\n"));
  await page.goto(`${ranger}/p/juliet/queue?filter=soundings`);
  const row = page.locator(".queue-row");
  await row.waitFor();
  check("reading: acceptance leaves the explicit request, and no flag in Evaluating", /every stage accepted/.test(await row.innerText()) && (await row.locator(".need-line").allTextContents()).join() === "Which harbor first?" && (await row.locator(".flag").count()) === 0, await row.innerText());
  await shot(page, "reading-queue");
  fs.writeFileSync(path.join(juliet, itemRel("survey")), surveyIndex("building"));
  await row.locator(".flag-still-building").waitFor();
  check("reading: still building is a flag in Building", true);

  // a plan ready to build is ready to hand off only in Building
  for (const [state, words, ready] of [["pending", "planned", []], ["building", "ready to hand off", ["kit"]]]) {
    fs.writeFileSync(path.join(juliet, itemRel("kit")), kitIndex(state));
    await page.goto(`${ranger}/p/juliet/queue?filter=kit`);
    await row.locator(".verdict").waitFor();
    const said = await row.innerText();
    const cli = show("queue", "--filter", "kit");
    check(`reading: a ready plan in ${state} is ${words}`, said.includes(words) && said.includes("mercurius: ready_to_build s_2") && cli.includes(words) && cli.includes("ready_to_build s_2"), { said, cli });
    check(`reading: and is:ready agrees in ${state}`, same(asked(juliet, "queue", "is:ready").slugs, ready));
  }
}

// saving: named filters over golf's items, in standalone Ranger. every write
// is compared with the file whole.
async function saving(context, page) {
  const url = (view, expression) => `${ranger}/p/golf${view === "queue" ? "/queue" : ""}${expression === undefined ? "" : `?${new URLSearchParams({ filter: expression })}`}`;
  const all = ["spray", "rudder", "keel", "mast"];
  const long = "tag:epic OR tag:strategic";
  const file = path.join(golf, filtersRel);
  const holds = (want) => until(() => fs.existsSync(file) && read(golf, filtersRel) === want);
  const bytes = () => (fs.existsSync(file) ? read(golf, filtersRel) : "absent");
  const box = filterBox(page);
  const names = page.getByRole("navigation", { name: "saved filters" });
  const current = () => names.locator("[aria-current=true]").allTextContents();
  const foundation = page.locator(".foundation");
  // the foundation as it reads: its name, or the expression it is unfolded to.
  const standsOn = () =>
    page.evaluate(() => {
      const el = document.querySelector(".foundation");
      return el && `[ ${el.querySelector("input")?.value ?? el.querySelector("button").textContent} ]`;
    });
  const filterIn = () => new URL(page.url()).searchParams.get("filter");
  const save = async (name, verb = "save") => {
    await page.getByRole("button", { name: "save", exact: true }).click();
    await page.getByLabel("save this filter as").fill(name);
    await page.locator(".name-form").getByRole("button", { name: verb, exact: true }).click();
  };
  const menu = async (name, action) => {
    await names.getByRole("button", { name: `${name} menu` }).click();
    await names.locator("[role=menu]").getByText(action).click();
  };
  const choose = (name) => names.getByRole("button", { name, exact: true }).click();
  // fresh opens an address in a tab of its own, as a first visit.
  const fresh = async (address, want) => {
    const tab = await context.newPage();
    tab.setDefaultTimeout(8000);
    await tab.goto(address);
    await filteredTo(tab, want);
    const seen = { filter: new URL(tab.url()).searchParams.get("filter"), folded: await tab.locator(".foundation").count(), said: (await tab.locator(".view-filter-error").allTextContents()).join(" ") };
    await tab.close();
    return seen;
  };

  await page.goto(url("roadmap"));
  await filteredTo(page, all);
  check("saved: with no default a view opens on everything, and says so in the address", filterIn() === "" && (await names.count()) === 0 && bytes() === "absent");

  await box.fill(long);
  await filteredTo(page, ["rudder", "keel"]);
  await save("Direction");
  const first = `filters:\n  Direction: '${long}'\n`;
  check("saved: the first save writes the file", await holds(first), bytes());
  await names.waitFor();
  check("saved: and the view stands on it, in brackets, with its expression showing", (await standsOn()) === `[ ${long} ]` && (await box.inputValue()) === "" && filterIn() === long && same(await current(), ["Direction"]), await standsOn());
  await shot(page, "saved-chosen");

  // narrowed, it folds to its name
  await box.click();
  await box.pressSequentially("subsystem:ui");
  await filteredTo(page, ["rudder"]);
  check("saved: a term after it folds it to its name", (await standsOn()) === "[ Direction ]" && filterIn() === `(${long}) subsystem:ui`, [await standsOn(), filterIn()]);
  check("saved: the CLI selects the same for the whole expression", same(asked(golf, "roadmap", filterIn()).slugs, ["rudder"]));
  await shot(page, "saved-narrowed");
  await box.fill("mast OR subsystem:ui");
  await filteredTo(page, ["rudder"]);
  check("saved: an OR added to it narrows and never widens", filterIn() === `(${long}) (mast OR subsystem:ui)`, filterIn());
  await box.fill("OR mast");
  await filteredTo(page, []);
  await box.fill("subsystem:ui kin:x");
  await page.locator(".view-filter-error").waitFor();
  check("saved: a diagnostic counts from the text the operator typed", (await page.locator(".view-filter-error").textContent()).startsWith("column 14: "), await page.locator(".view-filter-error").textContent());
  await box.fill("subsystem:ui");
  await filteredTo(page, ["rudder"]);
  await foundation.getByRole("button").click();
  check("saved: a click unfolds it where it stands", (await standsOn()) === `[ ${long} ]` && (await box.inputValue()) === "subsystem:ui");
  await shot(page, "saved-unfolded");
  await box.click();
  check("saved: and it folds again", (await standsOn()) === "[ Direction ]");

  // it survives a reload, another surface, and an item
  await page.reload();
  await filteredTo(page, ["rudder"]);
  check("saved: a reload keeps it apart from what narrows it", (await standsOn()) === "[ Direction ]" && (await box.inputValue()) === "subsystem:ui");
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(page, all);
  await page.getByRole("link", { name: "roadmap", exact: true }).click();
  await filteredTo(page, ["rudder"]);
  check("saved: so does a visit to the queue, which has its own", (await standsOn()) === "[ Direction ]" && (await box.inputValue()) === "subsystem:ui");

  // the refinement saved is an expression of its own
  await save("Direction in the UI");
  const second = `${first}  Direction in the UI: '(${long}) subsystem:ui'\n`;
  check("saved: a refinement saves as one expression", await holds(second), bytes());
  await until(async () => same(await current(), ["Direction in the UI"]));
  await choose("Direction");
  await filteredTo(page, ["rudder", "keel"]);
  const inner = foundation.locator("input");
  await inner.click();
  await inner.press("End");
  await page.keyboard.type(" OR tag:defect", { delay: 10 });
  await filteredTo(page, ["rudder", "keel", "mast"]);
  check("saved: editing in the brackets makes it ordinary text and loses no letters", (await standsOn()) === null && (await box.inputValue()) === `${long} OR tag:defect` && bytes() === second, await box.inputValue());
  await page.goBack();
  await filteredTo(page, ["rudder", "keel"]);
  check("saved: one Back returns to the saved filter", (await standsOn()) === `[ ${long} ]`);
  await page.goForward();
  await filteredTo(page, ["rudder", "keel", "mast"]);
  await save("Direction", "replace");
  const third = second.replace(`Direction: '${long}'`, `Direction: '${long} OR tag:defect'`);
  check("saved: the same name replaces in place", await holds(third), bytes());
  await choose("Direction in the UI");
  await filteredTo(page, ["rudder"]);
  check("saved: and leaves the refinement saved from it alone", filterIn() === `(${long}) subsystem:ui`);

  // an OR added to it stays apart when the foundation is edited
  await box.pressSequentially("keel OR rudder");
  await filteredTo(page, ["rudder"]);
  await foundation.getByRole("button").click();
  await inner.press("End");
  await page.keyboard.type(" steers", { delay: 10 });
  const apart = `(${long}) subsystem:ui steers (keel OR rudder)`;
  await until(() => filterIn() === apart);
  await filteredTo(page, ["rudder"]);
  check("saved: editing a narrowed foundation keeps an added OR to itself", (await box.inputValue()) === apart && (await standsOn()) === null, await box.inputValue());

  // taking the foundation away keeps what was added
  await choose("Direction");
  await filteredTo(page, ["rudder", "keel", "mast"]);
  await box.pressSequentially("leans");
  await filteredTo(page, ["mast"]);
  await box.press("Home");
  await box.press("Backspace");
  await filteredTo(page, ["mast"]);
  check("saved: Backspace at the start takes the foundation and leaves the terms", (await standsOn()) === null && (await box.inputValue()) === "leans" && filterIn() === "leans");

  // each view opens on its own
  const filtersOnly = third;
  await menu("Direction in the UI", "open roadmap on this");
  check("saved: one view's default is written alone", await holds(`${filtersOnly}defaults:\n  roadmap: Direction in the UI\n`), bytes());
  await menu("Direction in the UI", "open queue on this");
  check("saved: then the other's", await holds(`${filtersOnly}defaults:\n  roadmap: Direction in the UI\n  queue: Direction in the UI\n`), bytes());
  await menu("Direction", "open queue on this");
  const chosen = `${filtersOnly}defaults:\n  roadmap: Direction in the UI\n  queue: Direction\n`;
  check("saved: changing one leaves the other", await holds(chosen), bytes());
  check("saved: choosing defaults leaves the filter in view alone", filterIn() === "leans" && same(await listed(page), ["mast"]));
  await names.getByRole("button", { name: "Direction menu", exact: true }).click();
  await shot(page, "saved-menu");
  await page.keyboard.press("Escape");
  const onRoadmap = await fresh(url("roadmap"), ["rudder"]);
  const onQueue = await fresh(url("queue"), ["rudder", "keel", "mast"]);
  check("saved: a bare address opens each view on its default", onRoadmap.filter === `(${long}) subsystem:ui` && onRoadmap.folded === 1 && onQueue.filter === `${long} OR tag:defect`, [onRoadmap, onQueue]);
  await page.goto(url("roadmap"));
  await filteredTo(page, ["rudder"]);
  await page.getByRole("button", { name: "clear" }).click();
  await filteredTo(page, all);
  await page.reload();
  await filteredTo(page, all);
  check("saved: clearing outlasts a reload, whatever the default", filterIn() === "" && same(await current(), ["Everything"]));
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(page, ["rudder", "keel", "mast"]);
  await page.getByRole("link", { name: "roadmap", exact: true }).click();
  await filteredTo(page, all);
  check("saved: and a visit to the other view", filterIn() === "");
  check("saved: the CLI's --saved agrees, and a bare command shows everything", same(cliSaved("queue", "Direction").sort(), ["keel", "mast", "rudder"]) && same(cliSaved("queue").sort(), [...all].sort()));

  // a rename and a removal take both defaults along
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await menu("Direction", "open roadmap on this");
  await holds(chosen.replace("roadmap: Direction in the UI", "roadmap: Direction"));
  await box.fill("subsystem:ui");
  await filteredTo(page, ["rudder", "mast"]);
  await menu("Direction", "rename");
  await page.getByLabel("rename Direction").fill("Direction in the UI");
  await page.keyboard.press("Enter");
  await page.locator(".notice").waitFor();
  check("saved: a rename onto another name is refused", (await page.locator(".notice").textContent()).includes("already a filter"), await page.locator(".notice").textContent());
  await page.getByLabel("rename Direction").fill("Long view");
  await page.keyboard.press("Enter");
  const renamed = `filters:\n  Long view: '${long} OR tag:defect'\n  Direction in the UI: '(${long}) subsystem:ui'\ndefaults:\n  roadmap: Long view\n  queue: Long view\n`;
  check("saved: a rename moves both defaults in the one write", await holds(renamed), bytes());
  await until(async () => (await standsOn()) === "[ Long view ]");
  check("saved: and the view goes on standing on it", (await standsOn()) === "[ Long view ]" && (await box.inputValue()) === "subsystem:ui");
  await menu("Long view", "remove");
  const removed = `filters:\n  Direction in the UI: '(${long}) subsystem:ui'\ndefaults:\n`;
  check("saved: a removal clears both defaults", await holds(removed), bytes());
  await until(async () => (await standsOn()) === null);
  await filteredTo(page, ["rudder", "mast"]);
  check("saved: and leaves the view's filter as text", (await box.inputValue()) === `(${long} OR tag:defect) subsystem:ui`, await box.inputValue());

  // a form is held to the file it was opened on
  await box.fill("no:tag");
  await filteredTo(page, ["spray"]);
  await page.getByRole("button", { name: "save", exact: true }).click();
  await page.getByLabel("save this filter as").fill("Triage");
  const byHand = `# by hand\nfilters:\n  Triage: 'no:tag -state:inbox'\ndefaults:\n  roadmap: Triage\n`;
  fs.writeFileSync(file, byHand);
  await names.getByRole("button", { name: "Triage", exact: true }).waitFor();
  await page.keyboard.press("Enter");
  await page.locator(".notice", { hasText: "changed on disk" }).waitFor();
  check("saved: a name added by hand meanwhile is not overwritten", bytes() === byHand && (await page.locator(".name-form").count()) === 0 && (await box.inputValue()) === "no:tag" && same(await listed(page), ["spray"]), bytes());
  await save("Triage", "replace");
  check("saved: the form opened again on the file there is goes through", await holds(byHand.replace(" -state:inbox", "")), bytes());

  // defaults that cannot be used, and a file that cannot be read
  const broken = `filters:\n  Direction: 'tag:epic OR kin:x'\ndefaults:\n  roadmap: Direction\n  queue: Gone\n`;
  fs.writeFileSync(file, broken);
  const bad = await fresh(url("roadmap"), all);
  const gone = await fresh(url("queue"), all);
  check("saved: an unreadable default opens everything and says why", bad.filter === "" && bad.said.includes("Direction") && bad.said.includes("column 13") && bad.said.includes("kin is not a field"), bad);
  check("saved: so does one that names no filter", gone.filter === "" && gone.said.includes("Gone"), gone);
  await page.goto(url("roadmap"));
  await filteredTo(page, all);
  await shot(page, "saved-broken-default");
  await choose("Direction");
  check("saved: an unreadable expression opens as text, to be repaired", (await box.inputValue()) === "tag:epic OR kin:x" && (await standsOn()) === null && bytes() === broken);
  const unreadable = "filters:\n  Direction:\n    'tag:epic'\n";
  fs.writeFileSync(file, unreadable);
  await page.goto(url("roadmap"));
  await filteredTo(page, all);
  await box.fill("tag:epic");
  await filteredTo(page, ["rudder"]);
  const complaint = (await page.locator(".view-filter-error").allTextContents()).join(" ");
  check("saved: an unreadable file is explained, filters nothing and offers no save", complaint.includes("filters.yaml: line 2") && (await page.getByRole("button", { name: "save", exact: true }).count()) === 0 && bytes() === unreadable, complaint);
  fs.rmSync(file);
  check("saved: nothing else in the checkout changed", status(golf) === "", status(golf));

  // the same names over another project's items
  fs.writeFileSync(path.join(echo, filtersRel), `filters:\n  Direction: 'alpha OR delta'\ndefaults:\n  queue: Direction\n`);
  const elsewhere = await fresh(`${ranger}/p/echo/queue`, ["alpha", "delta"]);
  check("saved: another checkout has filters and defaults of its own", elsewhere.filter === "alpha OR delta" && elsewhere.folded === 1, elsewhere);
}

// fields: the pencil's form in two projects that declare subsystem in
// different shapes, every save compared with the whole file.
async function fields(page) {
  const open = async (name, slug) => {
    await page.goto(`${ranger}/p/${name}/i/${slug}`);
    await page.getByRole("button", { name: "edit", exact: true }).click();
    await page.locator("#editor-body").waitFor();
  };
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  const rows = () => page.locator(".editor-field .meta-label").allTextContents();
  const offered = () => page.locator(".entry-field [role=option]").allTextContents();
  const value = (name) => page.locator(`#editor-field-${name}`);
  const focused = (name) => value(name).evaluate((el) => el.getRootNode().activeElement === el);
  // saved is whether the file came to hold exactly want.
  const saved = async (root, slug, want) => {
    await press("save");
    await page.locator("#editor-body").waitFor({ state: "detached" });
    const got = read(root, itemRel(slug));
    return [got === want, got];
  };

  // a bare capture offers one thing, and an unused field leaves no line
  await open("hotel", "jot");
  check("fields: a bare capture shows no fields", (await rows()).length === 0 && (await page.getByRole("button", { name: "+ add field" }).count()) === 1);
  await shot(page, "fields-bare");
  await press("+ add field");
  check("fields: add field offers tags and this project's slots", same(await page.locator(".add-field .meta-mono").allTextContents(), ["tags", "subsystem", "milestone"]));
  await press("milestone");
  check("fields: an added field takes the caret and shows its suggestions", (await focused("milestone")) && same(await offered(), ["v0.1.x", "v0.2"]), await offered());
  await press("+ add field");
  await press("tags");
  await value("tags").pressSequentially("links");
  check("fields: a tag typed and saved without Enter is saved", ...(await saved(hotel, "jot", jot("Just a thought.").replace("---\n\n", "tags:\n  - links\n---\n\n"))));

  // the same item in both projects: a list where one value is declared is
  // shown as written, and left alone
  await open("hotel", "lamp");
  const malformed = page.locator(".field-malformed");
  check("fields: a value in the wrong shape shows its line and why", (await malformed.locator("pre").textContent()) === "subsystem: [ui, viewer]" && (await malformed.textContent()).includes("expected one string"), await malformed.textContent());
  await shot(page, "fields-malformed");
  await page.locator("#editor-title").fill("lamplight");
  check("fields: another edit leaves it as written", ...(await saved(hotel, "lamp", lamp.replace("title: lamp", "title: lamplight"))));
  const without = asked(hotel, "queue", "no:subsystem"), having = asked(hotel, "queue", "has:subsystem");
  check("fields: and no:subsystem finds it", same(without.slugs, ["lamp", "jot"]) && having.slugs.length === 0, { without, having });
  await open("hotel", "lamp");
  await press("repair in raw markdown");
  check("fields: its repair opens the file", (await page.locator(".page-editor").inputValue()) === read(hotel, itemRel("lamp")));

  await open("india", "lamp");
  check("fields: a many slot shows the list and an empty value has no row", same(await rows(), ["tags", "subsystem"]) && (await page.locator(".entry .meta-mono").allTextContents()).join() === "story,ui,viewer", await rows());
  check("fields: a value no list holds is marked", (await page.locator(".entry", { hasText: "viewer" }).locator(".item-only").count()) === 1 && (await page.locator(".entry", { hasText: "ui" }).locator(".item-only").count()) === 0);
  await value("subsystem").click();
  check("fields: focus offers what the item lacks", same(await offered(), ["cli"]), await offered());
  await shot(page, "fields-editor");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("engine room");
  await page.keyboard.press("Enter");
  await press("remove ui");
  // the choice on the way to the raw file
  await press("edit raw markdown");
  await press("stay in the form");
  const listed4 = await page.locator(".entry .meta-mono").allTextContents();
  check("fields: staying in the form keeps the draft", same(listed4, ["story", "viewer", "cli", "engine room"]), listed4);
  const picked = lamp.replace("subsystem: [ui, viewer]\n", "subsystem:\n  - viewer\n  - cli\n  - \"engine room\"\n").replace('"engine room"', "engine room");
  check("fields: picked, typed and removed values land, and nothing else moves", ...(await saved(india, "lamp", picked)));

  // the declaration changes under an open form
  await open("india", "lamp");
  await press("remove subsystem");
  await page.locator("#editor-title").fill("lantern");
  for (const [why, changed] of [["gone", "inherit: false\n"], ["one value now", "slots:\n  subsystem:\n    one: []\n"]]) {
    fs.writeFileSync(path.join(india, metadataRel), changed);
    await press("save");
    const said = page.locator(".local-notice");
    await until(async () => (await said.textContent()).includes(why === "gone" ? "does not declare subsystem" : "declares it the other way"));
    check(`fields: with the declaration ${why}, a clear and a title are refused together`, read(india, itemRel("lamp")) === picked && (await page.locator("#editor-title").inputValue()) === "lantern" && same(await rows(), ["tags"]), await said.textContent());
  }
  await shot(page, "fields-refused");
  fs.writeFileSync(path.join(india, metadataRel), "slots:\n  subsystem:\n    many: []\n");
  const cleared = picked.replace("title: lamp", "title: lantern").replace("subsystem:\n  - viewer\n  - cli\n  - engine room\n", "");
  check("fields: with other suggestions the same draft saves", ...(await saved(india, "lamp", cleared)));

  // a file that cannot be read is named in the form and costs only itself
  fs.writeFileSync(path.join(india, metadataRel), "slots: [\n");
  await open("india", "lamp");
  await press("+ add field");
  const problem = await page.locator(".editor-fields > .flag").textContent();
  check("fields: a broken project file is named, and the shared one still serves", problem.includes(path.join(india, metadataRel)) && same(await page.locator(".add-field .meta-mono").allTextContents(), ["subsystem"]), problem);
  await press("cancel");

  // completion and saved filters by each project's own declaration
  for (const [name, root, want] of [["hotel", hotel, ["subsystem:daemon", "subsystem:ui"]], ["golf", golf, ["subsystem:cli", "subsystem:ui"]]]) {
    await page.goto(`${ranger}/p/${name}?filter=`);
    await filterBox(page).pressSequentially("subsystem:");
    await page.locator(".view-filter [role=option]").first().waitFor();
    const terms = await page.locator(".view-filter [role=option]").allTextContents();
    check(`fields: ${name} completes its own values`, same(terms, want), terms);
    await filterBox(page).fill("");
    fs.writeFileSync(path.join(root, filtersRel), "filters:\n  Later: 'milestone:later'\n");
    await page.goto(`${ranger}/p/${name}?filter=`);
    await page.getByRole("button", { name: "Later", exact: true }).waitFor();
    const unreadable = await page.locator(".saved-names button.unreadable").count();
    check(`fields: ${name} reads a saved filter by its own names`, unreadable === (name === "golf" ? 1 : 0), unreadable);
    fs.rmSync(path.join(root, filtersRel));
  }
}

// layouts: the fields a filter lists after its |, on kilo in standalone
// Ranger and against the CLI.
async function layouts(page) {
  const url = (view, expression) => `${ranger}/p/kilo${view === "queue" ? "/queue" : ""}${expression === undefined ? "" : `?${new URLSearchParams({ filter: expression })}`}`;
  const box = filterBox(page);
  const count = page.locator(".view-filter .count");
  const filterIn = () => new URL(page.url()).searchParams.get("filter");
  const card = (title) => page.locator(".v2-card", { has: page.getByRole("link", { name: title, exact: true }) });
  const row = (title) => page.locator("tr.queue-row", { has: page.getByRole("link", { name: title, exact: true }) });
  const words = (text) => text.replace(/\s+/g, " ").trim();
  const headers = async () => (await page.locator("thead th").allTextContents()).join(" ");
  // what an item shows beside its title, in order.
  const onCard = async (title) => words((await card(title).locator(".card-fields").innerText()) ?? "");
  const cells = async (title) => (await row(title).locator("td").allInnerTexts()).slice(1).map(words);
  const printed = (view, ...args) => spawnSync(bin, [view, ...args], { cwd: kilo, env: serveEnv, encoding: "utf8" }).stdout;
  const linesOf = (text, slug) => {
    const lines = text.split("\n");
    const at = lines.findIndex((l) => l.includes(`(${slug})`));
    return lines.slice(at, at + 1 + lines.slice(at + 1).findIndex((l) => !l.startsWith("    "))).map((l) => l.trim());
  };
  const file = path.join(kilo, filtersRel);
  const saved = {
    Compact: "| tags milestone",
    Overview: "| tags milestone progress curation",
    Development: "state:building OR state:evaluating | tags progress curation",
    Releases: "has:milestone | milestone subsystem progress",
    Curation: "has:curation | progress curation",
  };
  const filters = `filters:\n${Object.entries(saved).map(([name, text]) => `  ${name}: '${text}'\n`).join("")}`;
  const names = page.getByRole("navigation", { name: "saved filters" });
  const choose = (name) => names.getByRole("button", { name, exact: true }).click();
  const brackets = page.locator(".foundation");
  const placed = () => box.evaluate((el) => [el.selectionStart, el.getRootNode().activeElement === el]);
  const pending = ["east", "south", "west"];

  // Lane options change presentation, even in a saved filter. The count
  // still describes the selection, including any matching captures.
  const compact = "state:pending | milestone hide:empty hide:inbox";
  fs.writeFileSync(file, filters + `  Focus: '${compact}'\n`);
  const headings = (view) => page.locator(view === "roadmap" ? ".lane h2" : ".table-lane th");
  const laneNames = async (view) => (await headings(view).allTextContents()).map((text) => text.trim().split(" ")[0]);
  for (const view of ["roadmap", "queue"]) {
    await page.goto(url(view, "| tags hide:inbox"));
    await filteredTo(page, ["north", ...pending]);
    check(`${view}: hiding Inbox keeps all five matches`, (await count.textContent()) === "5" && !(await laneNames(view)).includes("inbox"));
    check(`${view}: the CLI also omits the matching capture`, same(slugsIn(printed(view, "--filter", "| tags hide:inbox")), await listed(page)));
    await box.fill("state:pending | tags hide:empty");
    await filteredTo(page, pending);
    check(`${view}: hide empty keeps Inbox and its count`, (await headings(view).count()) === 2 && (await headings(view).allTextContents()).includes("inbox 0 of 1"));
    await choose("Focus");
    check(`${view}: saved lane options work together`, await until(async () => same(await laneNames(view), ["pending"]) && (await count.textContent()) === "3 of 5"));
    if (view === "roadmap") {
      check("the remaining lane uses the board width", (await page.locator(".lane").boundingBox()).width > 0.9 * (await page.locator(".board").boundingBox()).width);
    }
    await pick(page, view === "roadmap" ? card("East") : row("East"));
    check(`${view}: even hidden Inbox becomes a drop target`, (await headings(view).count()) === 5 && (await laneNames(view)).includes("inbox"));
    await page.keyboard.press("Escape");
    await page.mouse.up();
    check(`${view}: cancelling restores just Pending`, await until(async () => same(await laneNames(view), ["pending"])));
  }

  // Intercept writes in the page so neither browser needs clipboard access.
  await page.goto(url("queue", "| tags"));
  await filteredTo(page, kiloOrder);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { async writeText(text) {
      if (window.refuseCopy) throw new Error("refused");
      window.copied = text;
    } } });
  });
  const tick = (title) => row(title).getByRole("checkbox");
  const picks = page.locator(".pick-controls");
  const copy = (format) => picks.getByRole("button", { name: "Copy as " + format }).click();
  const copied = () => page.evaluate(() => window.copied);
  const idle = read(kilo, orderRel);
  const opacity = (title) => tick(title).evaluate((el) => getComputedStyle(el).opacity);
  await row("West").hover();
  check("pick: the header and the hovered row show their boxes", (await selectAll(page).evaluate((el) => getComputedStyle(el).opacity)) === "1" && (await opacity("West")) === "1" && (await opacity("South")) === "0");
  await tick("West").click();
  check("pick: now every checkbox shows", (await opacity("South")) === "1" && (await picks.innerText()).includes("1 selected"));
  await tick("East").click({ modifiers: ["Shift"] });
  check("pick: a backward range includes both ends", (await page.locator(".queue-pick:checked").count()) === 3);
  await shot(page, "queue-picking");
  await copy("markdown");
  const markdown = pending.map((slug) => `- [${slug[0].toUpperCase() + slug.slice(1)}](docs/future/${slug}/index.md)`).join("\n");
  check("pick: Markdown follows Queue order and ends picking", (await copied()) === markdown && (await picks.count()) === 0, await copied());
  await tick("Jot").click();
  await tick("North").click();
  await page.evaluate(() => window.refuseCopy = true);
  await copy("plain text");
  check("pick: clipboard refusal leaves the picks for retry", (await picks.innerText()).includes("copy failed") && (await page.locator(".queue-pick:checked").count()) === 2);
  await page.evaluate(() => window.refuseCopy = false);
  await copy("plain text");
  check("pick: plain text lists directories across lanes", (await copied()) === "docs/future/north/\ndocs/future/jot/" && (await picks.count()) === 0, await copied());
  await tick("South").focus();
  check("pick: keyboard focus shows the checkbox", (await opacity("South")) === "1");
  await page.keyboard.press("Space");
  await picks.waitFor();
  await page.keyboard.press("Escape");
  check("pick: Escape cancels", (await picks.count()) === 0);
  await tick("East").click();
  await tick("South").click();
  await box.fill("state:pending -Down | tags");
  await filteredTo(page, ["east", "west"]);
  check("pick: filtering releases a hidden pick", (await picks.innerText()).includes("1 selected"));
  await tick("West").click({ modifiers: ["Shift"] });
  await copy("plain text");
  check("pick: a range skips hidden rows", (await copied()) === "docs/future/east/\ndocs/future/west/", await copied());
  await tick("West").click();
  await picks.getByRole("button", { name: "cancel" }).click();
  check("pick: cancel leaves the clipboard and order alone", (await picks.count()) === 0 && (await copied()) === "docs/future/east/\ndocs/future/west/" && read(kilo, orderRel) === idle);
  const borders = await row("East").locator("td").evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).borderBottomColor));
  check("queue: only the lane heading has a rule", borders.every((c) => c === "rgba(0, 0, 0, 0)") && (await page.locator(".lane-title").first().evaluate((el) => getComputedStyle(el, "::after").height)) === "1px", borders);

  const all = selectAll(page);
  await all.click();
  check("pick: the header picks every filtered row", (await all.isChecked()) && (await picks.innerText()).includes("2 selected"));
  await box.fill("-Down | tags hide:inbox");
  await filteredTo(page, ["north", "east", "west"]);
  check("pick: widening the filter leaves new rows unpicked", (await all.evaluate((el) => el.indeterminate)) && !(await tick("North").isChecked()));
  await all.press("Space");
  await copy("plain text");
  check("pick: completing the selection skips the hidden row and Inbox", (await copied()) === "docs/future/north/\ndocs/future/east/\ndocs/future/west/", await copied());
  await all.click();
  await all.click();
  check("pick: the checked header clears the picks", !(await all.isChecked()) && (await picks.count()) === 0);
  await box.fill("state:evaluating");
  await filteredTo(page, []);
  check("pick: an empty Queue disables the header box", (await all.isDisabled()) && !(await all.isChecked()));

  // the design's own filters. north and east say what each lists, in order.
  fs.writeFileSync(file, `${filters}defaults:\n  roadmap: Compact\n  queue: Overview\n`);
  const review = "Which way up? And how far? one: built, waiting for acceptance";
  for (const [name, shows, north, east] of [
    ["Compact", kiloOrder, ["epic", "v1"], ["story", "v2"]],
    ["Overview", kiloOrder, ["epic", "v1", "stage 1 of 2, built terminus: clean abc", review], ["story", "v2", "", ""]],
    ["Development", ["north"], ["epic", "stage 1 of 2, built terminus: clean abc", review]],
    ["Releases", ["north", "east"], ["v1", "", "stage 1 of 2, built terminus: clean abc"], ["v2", "ui cli", ""]],
    ["Curation", ["north"], ["stage 1 of 2, built terminus: clean abc", review]],
  ]) {
    await page.goto(url("queue", saved[name]));
    await filteredTo(page, shows);
    const fields = saved[name].split("| ")[1];
    check(`layout: ${name} heads the queue with its fields`, (await headers()) === `item ${fields}`, await headers());
    check(`layout: and north has them in order`, same(await cells("North"), north), await cells("North"));
    if (east) check(`layout: with a cell for what east has not got`, same(await cells("East"), east), await cells("East"));
    const cli = printed("queue", "--saved", name);
    check(`layout: the CLI's --saved ${name} lists the same items`, same(slugsIn(cli), await listed(page)) && cli === printed("queue", "--filter", saved[name]), cli);
    await page.goto(url("roadmap", saved[name]));
    await filteredTo(page, shows);
    const face = north.map((text) => (text === review ? "3 requests" : text.replace(" terminus: clean abc", ""))).filter(Boolean).join(" ");
    check(`layout: a card skips what is absent under ${name}`, (await onCard("North")) === face, await onCard("North"));
  }
  check("layout: the CLI keeps the order", same(linesOf(printed("queue", "--filter", "east | milestone subsystem tags source"), "east"), ["- East (east) [milestone: v2] [subsystem: ui, cli] [story] [source: review|rehearsal]"]));
  check("layout: on lines of their own after a long one", same(linesOf(printed("roadmap", "--filter", "jot | progress tags"), "jot"), ["- Jot (jot)", "1 open of 2"]) && same(linesOf(printed("roadmap", "--filter", "north | progress milestone"), "north").slice(-2), ["stage 1 of 2 (one): built [terminus: clean abc]", "[milestone: v1]"]), printed("roadmap", "--filter", "north | progress milestone"));

  // no |, a bare one, and lists that are not lists
  for (const [expression, head, text] of [
    ["", "item tags progress curation", "5"],
    ["|", "item", "5"],
    ["| milestone", "item milestone", "5"],
    ["| milestone tags", "item milestone tags", "5"],
    ["tag:nonsense | milestone", "item milestone", "0 of 5"],
    ["-state:inbox | milestone", "item milestone", "4 of 5"],
  ]) {
    await page.goto(url("queue", expression));
    await until(async () => (await headers()) === head && (await count.textContent()) === text);
    check(`layout: "${expression}" shows ${head} and counts ${text}`, (await headers()) === head && (await count.textContent()) === text, [await headers(), await count.textContent()]);
    const spans = await page.locator(".table-lane th").evaluateAll((els) => els.map((el) => el.colSpan));
    check("layout: and a lane spans every column", spans.length > 0 && spans.every((n) => n === head.split(" ").length), spans);
  }
  await shot(page, "layout-queue-single");
  check("layout: an Inbox filtered out still counts", (await page.locator(".table-lane", { hasText: "inbox" }).innerText()).trim() === "inbox 0 of 1");
  for (const [expression, column] of [["| tags tags", 8], ["| area", 3], ["tag:epic | tags | milestone", 17], ["kin:a | tags", 1]]) {
    await page.goto(url("queue", expression));
    const said = page.locator(".view-filter-error");
    await said.waitFor();
    const cli = asked(kilo, "queue", expression);
    check(`layout: ${expression} is refused at column ${column}, as the CLI does`, (await said.textContent()).startsWith(`column ${column}: `) && !cli.ok && cli.error.includes(await said.textContent()), [await said.textContent(), cli.error]);
  }

  // a value holding a |, completed, clicked and saved
  const quoted = 'source:"review|rehearsal"';
  await page.goto(url("roadmap", "south OR east | source tags"));
  await filteredTo(page, ["south", "east"]);
  await card("East").locator(".slot-value", { hasText: "review|rehearsal" }).click();
  await filteredTo(page, ["east"]);
  check("layout: a clicked value is quoted, ahead of the list", (await box.inputValue()) === `(south OR east) ${quoted} | source tags`, await box.inputValue());
  await page.goBack();
  await filteredTo(page, ["south", "east"]);
  await card("East").locator(".slot-value").click({ modifiers: ["Alt"] });
  await filteredTo(page, ["south"]);
  check("layout: an Alt-click excludes it", (await box.inputValue()) === `(south OR east) -${quoted} | source tags`, await box.inputValue());
  await page.goto(url("roadmap", " | source tags"));
  await filteredTo(page, kiloOrder);
  await box.click();
  await box.press("Home");
  await box.pressSequentially("source:rev");
  await box.press("ArrowDown");
  await box.press("Enter");
  await filteredTo(page, ["east"]);
  check("layout: completion ahead of the list quotes it too", (await box.inputValue()) === `${quoted}  | source tags` && same(await placed(), [quoted.length + 1, true]), [await box.inputValue(), await placed()]);
  await box.press("End");
  await box.pressSequentially(" ");
  await box.press("ArrowDown");
  const offered = await page.locator(".view-filter [role=option]").allTextContents();
  check("layout: after the | it offers unlisted fields and lane options", same(offered, ["subsystem", "milestone", "progress", "curation", "hide:empty", "hide:inbox"]), offered);
  await box.press("Escape");
  await box.pressSequentially("mil");
  await box.press("ArrowDown");
  await box.press("Enter");
  await until(async () => (await onCard("East")) === "review|rehearsal story v2");
  check("layout: a completed field shows at the end", (await onCard("East")) === "review|rehearsal story v2" && filterIn() === `${quoted}  | source tags milestone `, [await onCard("East"), filterIn()]);
  await card("East").locator(".slot-value", { hasText: "v2" }).click();
  await until(() => filterIn() === `${quoted} milestone:v2 | source tags milestone`);
  await page.getByRole("button", { name: "save", exact: true }).click();
  await page.getByLabel("save this filter as").fill("Rehearsed");
  await page.keyboard.press("Enter");
  const wrote = `  Rehearsed: '${quoted} milestone:v2 | source tags milestone'\n`;
  check("layout: saved, the value and the order hold", await until(() => read(kilo, filtersRel).includes(wrote)), read(kilo, filtersRel));
  await page.goto(url("queue"));
  await filteredTo(page, kiloOrder);
  await choose("Rehearsed");
  await filteredTo(page, ["east"]);
  check("layout: and reopen in the other view", (await headers()) === "item source tags milestone" && (await brackets.locator("input").inputValue()) === `${quoted} milestone:v2` && (await box.inputValue()) === " | source tags milestone", await box.inputValue());

  // each view on its own default. Compact has no selection, so no brackets
  fs.writeFileSync(file, `${filters}defaults:\n  roadmap: Compact\n  queue: Overview\n`);
  await page.goto(url("roadmap"));
  await filteredTo(page, kiloOrder);
  check("layout: a default of fields alone goes on the line, with no brackets", (await box.inputValue()) === " | tags milestone" && (await brackets.count()) === 0 && filterIn() === "| tags milestone" && (await count.textContent()) === "5", await box.inputValue());
  await shot(page, "layout-compact");
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await until(async () => (await headers()) === "item tags milestone progress curation");
  check("layout: and the queue opens on its own", (await box.inputValue()) === " | tags milestone progress curation", await box.inputValue());
  await shot(page, "layout-overview");
  await box.press("Home");
  await box.pressSequentially("tag:story");
  await filteredTo(page, ["east", "south"]);
  await page.getByRole("link", { name: "roadmap", exact: true }).click();
  await filteredTo(page, kiloOrder);
  await names.getByRole("button", { name: "Development menu" }).click();
  await names.locator("[role=menu]").getByText("open roadmap on this").click();
  await until(() => read(kilo, filtersRel).includes("  roadmap: Development\n"));
  await page.getByRole("link", { name: "queue", exact: true }).click();
  await filteredTo(page, ["east", "south"]);
  check("layout: changing one default leaves the other view's text", (await box.inputValue()) === "tag:story | tags milestone progress curation", await box.inputValue());

  // narrowed, only the selection is in the brackets
  await page.goto(url("roadmap"));
  await filteredTo(page, ["north"]);
  await box.click();
  await box.press("Home");
  await box.pressSequentially("milestone:v1", { delay: 20 });
  await until(() => filterIn() === "(state:building OR state:evaluating) milestone:v1 | tags progress curation");
  check(
    "layout: a narrowed filter reads [ Development ] terms | fields",
    (await brackets.locator("button").textContent()) === "Development" && (await box.inputValue()) === "milestone:v1 | tags progress curation" && (await box.evaluate((el) => el.selectionStart)) === 12,
    [filterIn(), await box.inputValue()],
  );
  await shot(page, "layout-development");
  await box.fill("milestone:v1 kin:x | tags progress curation");
  const said = page.locator(".view-filter-error");
  await said.waitFor();
  check("layout: a diagnostic in the terms counts along the line", (await said.textContent()).startsWith("column 14: "), await said.textContent());
  await box.fill("milestone:v1 | tags progress curation gone");
  await until(async () => (await said.count()) === 1 && (await said.textContent()).includes("gone"));
  check(
    "layout: an edit to the fields makes the line ordinary text",
    (await brackets.count()) === 0 && (await box.inputValue()) === "(state:building OR state:evaluating) milestone:v1 | tags progress curation gone" && (await said.textContent()).startsWith("column 76: "),
    [await box.inputValue(), await said.textContent()],
  );
  await page.goto(url("roadmap"));
  await filteredTo(page, ["north"]);
  await box.press("Home");
  await box.press("Backspace");
  await filteredTo(page, kiloOrder);
  check("layout: Backspace takes the selection away and leaves the fields", (await box.inputValue()) === "| tags progress curation", await box.inputValue());

  // Compact with its fields changed, saved under another name and then not
  await choose("Compact");
  await until(() => filterIn() === "| tags milestone");
  check("layout: choosing a list leaves the caret ahead of it", same(await placed(), [0, true]), await placed());
  await box.fill(" | progress");
  await until(async () => (await onCard("Jot")) === "1 of 2 checked" && (await card("East").locator(".card-fields").innerText()) === "");
  await page.getByRole("button", { name: "save", exact: true }).click();
  await page.getByLabel("save this filter as").fill("Moving");
  await page.keyboard.press("Enter");
  check("layout: fields alone are saved", await until(() => read(kilo, filtersRel).includes("  Moving: '| progress'\n")), read(kilo, filtersRel));
  await until(async () => (await box.inputValue()) === " | progress" && (await names.locator("[aria-current=true]").textContent()) === "Moving");
  await choose("Compact");
  await until(async () => (await onCard("North")) === "epic v1");
  check("layout: and Compact is as it was", (await box.inputValue()) === " | tags milestone" && read(kilo, filtersRel).includes("  Compact: '| tags milestone'\n"));
  await box.press("End");
  for (let i = 0; i < "tags milestone".length; i++) await box.press("Backspace");
  await box.pressSequentially("progress");
  await until(() => filterIn() === "| progress");
  await box.press("Home");
  await box.pressSequentially("tag:story ");
  await filteredTo(page, ["east", "south"]);
  await card("East").locator(".card-link").click();
  await page.getByRole("link", { name: "south", exact: true }).click();
  await page.locator(".item-title-row h2", { hasText: "South" }).waitFor();
  await page.goBack();
  await page.goBack();
  await filteredTo(page, ["east", "south"]);
  check("layout: an item, a link and Back keep the working fields", filterIn() === "tag:story | progress", filterIn());
  await card("East").locator(".card-link").click();
  await page.getByRole("link", { name: "south", exact: true }).click();
  await page.getByRole("button", { name: "edit", exact: true }).click();
  await page.locator("#editor-body").fill("- [ ] dig");
  await page.getByRole("button", { name: "save", exact: true }).click();
  await filteredTo(page, ["east", "south"]);
  await until(async () => (await onCard("South")) === "0 of 1 checked");
  check("layout: so does Save on a linked item", filterIn() === "tag:story | progress" && (await onCard("South")) === "0 of 1 checked", filterIn());
  await box.press("Home");
  for (let i = 0; i < "tag:story".length; i++) await box.press("Delete");
  await filteredTo(page, kiloOrder);
  check("layout: taking the term away leaves them", (await box.inputValue()).trim() === "| progress", await box.inputValue());
  await choose("Compact");
  check("layout: until Compact is chosen again", await until(async () => (await onCard("North")) === "epic v1" && filterIn() === "| tags milestone"));
  await page.getByRole("button", { name: "clear" }).click();
  check("layout: clear resets the selection and the fields", await until(async () => (await box.inputValue()) === "" && (await onCard("North")) === "epic stage 1 of 2, built 3 requests"), await onCard("North"));

  // an answer still on its way changes neither the items nor the fields
  await box.fill("tag:story | tags");
  await filteredTo(page, ["east", "south"]);
  let letGo;
  let gate = new Promise((resolve) => (letGo = resolve));
  await page.route("**/v2/project?*", async (route) => {
    const answer = await route.fetch();
    await gate;
    await route.fulfill({ response: answer });
  });
  await box.fill("tag:defect | subsystem");
  await page.waitForTimeout(400);
  check("layout: while an answer is awaited the last items keep the last fields", same(await listed(page), ["east", "south"]) && (await onCard("East")) === "story", await onCard("East"));
  letGo();
  await filteredTo(page, ["west"]);
  check("layout: then both change together", (await onCard("West")) === "ui", await onCard("West"));
  await page.unrouteAll({ behavior: "wait" });

  // a drag beside a hidden neighbor, with a list of its own. the read after
  // the first drop is held, and a second drag begins before it lands.
  const order = () => read(kilo, orderRel);
  const list = (...slugs) => slugs.map((slug) => `- ${slug}\n`).join("");
  fs.appendFileSync(path.join(kilo, itemRel("east")), "\nUncommitted.\n");
  for (const view of ["roadmap", "queue"]) {
    const item = view === "queue" ? row : card;
    const fields = async () => (view === "queue" ? [await headers(), ...(await cells("East"))].join(" ") : onCard("East"));
    const shown = view === "queue" ? "item milestone subsystem v2 ui cli" : "v2 ui cli";
    fs.writeFileSync(path.join(kilo, orderRel), list("north", "east", "south", "west", "jot"));
    const expression = "state:pending -dig | milestone subsystem";
    await page.goto(url(view, expression));
    await filteredTo(page, ["east", "west"]);
    gate = new Promise((resolve) => (letGo = resolve));
    let holding = false;
    let waiting = 0;
    await page.route("**/v2/project?*", async (route) => {
      if (!holding) return route.continue();
      waiting++;
      await gate;
      await route.continue();
    });
    await pick(page, item("West"));
    if (view === "roadmap") check("layout: the dragged copy has the listed fields", words(await page.locator(".card-overlay .card-fields").innerText()) === "ui", await page.locator(".card-overlay").innerText());
    await over(page, item("East"), 0.2);
    const seen = await edges(page, item("East"), 0.85);
    check(`layout, ${view}: the mark and the red edge show with fewer fields`, near(seen.top, slate) && near(seen.left, [220, 38, 38]), seen);
    holding = true;
    await release(page);
    check(`layout, ${view}: a drop beside what shows passes what is hidden`, await until(() => order() === list("north", "west", "east", "south", "jot")), order());
    await until(() => waiting > 0);
    check(`layout, ${view}: the drop keeps its rows and fields while the read is held`, same(await listed(page), ["west", "east"]) && (await fields()) === shown, [await listed(page), await fields()]);
    await pick(page, item("West"));
    await over(page, item("East"), 0.8);
    check(`layout, ${view}: so does a second drag begun before it lands`, waiting > 0 && same(await listed(page), ["west", "east"]) && (await fields()) === shown, [await listed(page), await fields()]);
    letGo();
    await page.waitForTimeout(500);
    check(`layout, ${view}: and still when it has`, same(await listed(page), ["west", "east"]) && (await fields()) === shown, [await listed(page), await fields()]);
    await release(page);
    check(`layout, ${view}: the second drop lands on disk`, await until(() => order() === list("north", "east", "west", "south", "jot")), order());
    await page.unrouteAll({ behavior: "wait" });
    await until(async () => same(await listed(page), ["east", "west"]));
    await page.getByRole("button", { name: "clear" }).click();
    await filteredTo(page, kiloOrder);
    check(`layout, ${view}: and clearing shows the whole order`, same((await listed(page)).filter((slug) => pending.includes(slug)), ["east", "west", "south"]), await listed(page));
  }

  // a queue of titles alone, and a card with its requests open
  fs.writeFileSync(path.join(kilo, orderRel), list(...kiloOrder));
  await page.goto(url("queue", "|"));
  await filteredTo(page, kiloOrder);
  await drag(page, row("South"), row("East"), 0.2);
  check("layout: a queue of titles alone is dragged like any other", await until(() => order() === list("north", "south", "east", "west", "jot")), order());
  await page.goto(url("roadmap", "| curation tags"));
  await filteredTo(page, kiloOrder);
  check("layout: fields run in the order listed, requests first", (await onCard("North")) === "3 requests epic", await onCard("North"));
  await card("North").locator("summary").click();
  await card("North").getByText("Which way up?").waitFor();
  await shot(page, "layout-requests-open");
  const title = await card("North").locator(".card-title").boundingBox();
  await page.mouse.move(title.x + 80, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + 96, title.y + title.height / 2 + 10, { steps: 4 });
  await over(page, page.locator(".lane h2", { hasText: "horizon" }));
  await release(page);
  check("layout: a card with its requests open still moves", await until(() => read(kilo, itemRel("north")).includes("state: horizon")), read(kilo, itemRel("north")));

  // Drop onto a lane the saved display would normally hide. The header
  // takes a lane-only move, and clearing the filter finds the item there.
  for (const [view, title] of [["roadmap", "East"], ["queue", "West"]]) {
    const slug = title.toLowerCase();
    const before = order();
    await page.goto(url(view, compact));
    await filteredTo(page, view === "roadmap" ? pending : ["south", "west"]);
    const destination = headings(view).filter({ hasText: "inbox" });
    await drag(page, view === "roadmap" ? card(title) : row(title), destination);
    check(`${view}: a drop on hidden Inbox preserves rank`, await until(() => read(kilo, itemRel(slug)).includes("state: inbox")) && order() === before);
    await page.getByRole("button", { name: "clear" }).click();
    await filteredTo(page, kiloOrder);
    const inbox = page.locator(view === "roadmap" ? ".lane" : "tbody", {
      has: page.locator("h2, th", { hasText: "inbox" }),
    });
    check(`${view}: clear shows the moved item in Inbox`, (await inbox.getByRole("link", { name: title, exact: true }).count()) === 1);
  }
}

// batching: the metadata form over picked queue rows, on lima in standalone
// Ranger. compare the three-item example against the complete files.
async function batching(page) {
  const url = (expression) => `${ranger}/p/lima/queue?${new URLSearchParams({ filter: expression })}`;
  const row = (title) => page.locator("tr.queue-row", { has: page.getByRole("link", { name: title, exact: true }) });
  const tick = (title) => row(title).getByRole("checkbox");
  const picks = page.locator(".pick-controls");
  const form = page.locator(".batch-form");
  const button = (name) => form.getByRole("button", { name, exact: true });
  const apply = button("apply");
  const says = () => form.getByRole("status").textContent();
  const value = (name) => form.locator(`#editor-field-${name}`);
  const focused = (name) => value(name).evaluate((el) => el === document.activeElement);
  const offered = async () => (await form.locator("[role=option]").allTextContents());
  const rows = () => form.getByLabel("field", { exact: true }).evaluateAll((els) => els.map((el) => el.value));
  const headers = async () => (await page.locator("thead th").allTextContents()).join(" ");
  // what a row previews, with its struck values in brackets.
  const previewed = (title) =>
    row(title).locator("td").evaluateAll((cells) =>
      cells.slice(1).map((cell) => [...cell.querySelectorAll(".marks > *")].map((el) => (el.localName === "del" ? `[${el.textContent}]` : el.textContent)).join(" ")),
    );
  const files = () => Object.fromEntries(Object.keys(limaFields).map((slug) => [slug, read(lima, itemRel(slug))]));
  const start = () => Object.fromEntries(Object.keys(limaFields).map((slug) => [slug, limaItem(slug)]));
  const reset = () => Object.entries(start()).forEach(([slug, text]) => fs.writeFileSync(path.join(lima, itemRel(slug)), text));
  const edit = async (...titles) => {
    for (const title of titles) await tick(title).click();
    await picks.getByRole("button", { name: "Edit metadata" }).click();
    await form.waitFor();
  };
  const add = async (name) => {
    if (!(await button(name).count())) await button("+ add field").click();
    await button(name).click();
  };
  const patches = [];
  page.on("request", (request) => request.method() === "PATCH" && patches.push(request.postDataJSON()));

  // the example, across three lanes, with hush out of view and no column for
  // the subsystem.
  const view = "-hush -wrong | tags milestone";
  await page.goto(url(view));
  await filteredTo(page, ["atlas", "beam", "crest", "dune"]);
  await tick("Atlas").click();
  await tick("Crest").click({ modifiers: ["Shift"] });
  const boxes = await picks.locator("button").evaluateAll((els) => els.map((el) => [el.title || el.textContent, el.offsetWidth, el.offsetHeight].join()));
  check("batch: the pencil sits between the copies and cancel, the same size", /^Copy as markdown,(.*)\|Copy as plain text,\1\|Edit metadata,\1\|cancel,/.test(boxes.join("|")), boxes);
  await shot(page, "batch-picked");
  await picks.getByRole("button", { name: "Edit metadata" }).click();
  check("batch: the form opens with the count, the fields and nothing to apply",
    (await form.innerText()).startsWith("3 selected") && same(await form.locator(".add-field .meta-mono").allTextContents(), ["tags", "subsystem", "milestone"]) && (await rows()).length === 0 && (await apply.isDisabled()), await form.innerText());
  const example = async () => {
    await add("milestone");
    await page.keyboard.type("v0.1.x");
    await add("subsystem");
    await page.keyboard.type("ui");
    await page.keyboard.press("Enter");
    await add("tags");
    await form.getByLabel("what to do with tags").selectOption("remove");
    await value("tags").click();
  };
  await add("milestone");
  check("batch: a chosen field takes the caret and says who carries a value", (await focused("milestone")) && same(await offered(), ["v0.1.x on 1 of 3", "v0.2"]), await offered());
  await page.keyboard.press("Escape");
  check("batch: Escape closes the suggestions first", (await offered()).length === 0 && (await form.count()) === 1);
  check("batch: a row with nothing in it holds Apply", (await apply.isDisabled()) && (await says()) === "0 of 3 will change", await says());
  await button("drop the milestone change").click();
  check("batch: a dropped row leaves nothing", (await rows()).length === 0 && (await form.locator(".marks").count()) === 0);
  await example();
  check("batch: Remove offers what the picks hold", same(await offered(), ["spike on 2 of 3", "story on 2 of 3", "epic on 1 of 3"]), await offered());
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  check("batch: an edited field with no column gets one", (await headers()) === "item tags milestone subsystem", await headers());
  const preview = [await previewed("Atlas"), await previewed("Beam"), await previewed("Crest"), await previewed("Dune")];
  check("batch: the rows show what will change", same(preview, [["story [spike]", "v0.1.x", "+ui"], ["story", "+v0.1.x", "cli +ui"], ["epic [spike]", "+v0.1.x", "ui"], ["", "", ""]]), preview);
  check("batch: and the form counts them", (await says()) === "3 of 3 will change" && (await apply.isEnabled()), await says());
  await shot(page, "batch-example");
  check("batch: the picks and the filter are held", (await tick("Dune").isDisabled()) && (await page.locator(".view-filter[inert]").count()) === 1);
  await pick(page, row("Dune"));
  check("batch: and no row can be dragged", (await page.locator(".card-overlay").count()) === 0);
  await page.mouse.up();
  await row("Dune").locator(".tag-pill").click();
  check("batch: nor does a value narrow the view", page.url() === url(view), page.url());

  // cancel, then the same again for real
  await button("cancel").click();
  check("batch: cancel gives back the picks and writes nothing",
    (await picks.innerText()).startsWith("3 selected") && (await headers()).endsWith("tags milestone") && same(files(), start()) && patches.length === 0, await picks.innerText());
  await page.keyboard.press("Enter");
  await form.waitFor();
  await page.keyboard.press("Escape");
  check("batch: Escape in the form does too", (await form.count()) === 0 && (await page.locator(".queue-pick:checked").count()) === 3);
  await page.keyboard.press("Escape");
  check("batch: and again clears the picks", (await picks.count()) === 0);
  const visible = view + " hide:inbox";
  await filterBox(page).fill(visible);
  await filteredTo(page, ["atlas", "beam", "crest"]);
  await selectAll(page).click();
  await edit();
  check("batch: the form holds the full selection", (await selectAll(page).isChecked()) && (await selectAll(page).isDisabled()));
  await example();
  await page.keyboard.type("spike");
  await apply.click();
  await page.getByText("3 items updated").waitFor();
  const after = {
    ...start(),
    atlas: limaItem("atlas", "state: building\ntags:\n  - story\nmilestone: v0.1.x\nsubsystem:\n  - ui"),
    beam: limaItem("beam", "state: pending # soon\nx-owner: michael\ntags: [story]\nsubsystem:\n  - cli\n  - ui\nmilestone: v0.1.x"),
    crest: limaItem("crest", "state: horizon\ntags:\n  - epic\nsubsystem: [ui]\nmilestone: v0.1.x"),
  };
  check("batch: one Apply lands the example and nothing else", same(files(), after) && status(lima).split("\n").length === 3 && patches.length === 1, { files: files(), status: status(lima) });
  check("batch: it named the picks in Queue order", same(patches[0].items.map((item) => item.slug), ["atlas", "beam", "crest"]), patches[0]);
  await filteredTo(page, ["atlas", "beam", "crest"]);
  check("batch: then the form, its column and the picks are gone", (await form.count()) === 0 && (await picks.count()) === 0 && !(await selectAll(page).isChecked()) && (await headers()) === "item tags milestone" && page.url() === url(visible), await headers());

  // a replacement keeps the order entered, on screen and on disk
  await edit("Crest");
  await add("tags");
  await form.getByLabel("what to do with tags").selectOption("replace");
  await value("tags").click();
  for (const tag of ["story", "epic"]) {
    await page.keyboard.type(tag);
    await page.keyboard.press("Enter");
  }
  check("batch: a replacement shows the resulting order", (await previewed("Crest"))[0] === "+story epic", await previewed("Crest"));
  await apply.click();
  await page.getByText("1 item updated").waitFor();
  check("batch: and writes it", read(lima, itemRel("crest")).includes("tags:\n  - story\n  - epic\n"), read(lima, itemRel("crest")));

  // assigned items leave a no:milestone view together, once it has answered
  reset();
  await page.goto(url("no:milestone"));
  await filteredTo(page, ["beam", "crest", "dune"]);
  await edit("Beam", "Crest");
  await add("milestone");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  let letGo;
  const gate = new Promise((resolve) => (letGo = resolve));
  await page.route("**/v2/project?*", async (route) => {
    await gate;
    await route.continue();
  });
  await apply.click();
  await page.getByText("2 items updated").waitFor();
  check("batch: the rows stay until the filter answers", same(await listed(page), ["beam", "crest", "dune"]) && (await form.count()) === 0, await listed(page));
  letGo();
  await filteredTo(page, ["dune"]);
  await page.unrouteAll({ behavior: "wait" });
  check("batch: then both leave and the item nobody picked stays", ["beam", "crest"].every((slug) => read(lima, itemRel(slug)).includes("milestone: v0.1.x")) && read(lima, itemRel("dune")) === limaItem("dune"));

  // a field that needs repair, asked for and not
  await page.goto(url("| tags"));
  await filteredTo(page, Object.keys(limaFields));
  await edit("Wrong", "Atlas");
  await add("subsystem");
  await page.keyboard.type("cli");
  check("batch: a field that cannot be read is named, and holds Apply", (await form.locator(".flag").innerText()).startsWith("Wrong: subsystem cannot be read") && (await apply.isDisabled()), await form.innerText());
  await form.getByLabel("field", { exact: true }).selectOption("tags");
  await page.keyboard.type("later");
  check("batch: changing the field starts it fresh and leaves that one alone", same(await rows(), ["tags"]) && (await form.locator(".flag").count()) === 0 && (await apply.isEnabled()));

  // the declaration changes under the draft, which stays to say why
  await form.getByLabel("field", { exact: true }).selectOption("milestone");
  await page.keyboard.type("v0.2");
  const declared = read(lima, metadataRel);
  const written = files();
  fs.writeFileSync(path.join(lima, metadataRel), "slots:\n  milestone:\n    many: []\n");
  await apply.click();
  await form.locator(".local-notice").waitFor();
  check("batch: a refusal keeps the draft and says why", (await form.locator(".local-notice").innerText()).includes("the other way") && (await value("milestone").inputValue()) === "v0.2" && same(files(), written));
  fs.writeFileSync(path.join(lima, metadataRel), declared);
  await button("cancel").click();
  await picks.getByRole("button", { name: "cancel" }).click();

  // a pick changed on disk since the form opened, then a request aborted before it reaches Ranger
  const notice = page.locator(".notice");
  await edit("Atlas", "Dune");
  await add("tags");
  await page.keyboard.type("later");
  fs.appendFileSync(path.join(lima, itemRel("dune")), "\nBy hand.\n");
  written.dune = read(lima, itemRel("dune"));
  await apply.click();
  await notice.waitFor();
  check("batch: a stale pick refuses them all and closes the form", (await notice.innerText()).includes("changed on disk") && same(files(), written) && (await form.count()) === 0 && (await picks.count()) === 0, await notice.innerText());
  await notice.click();
  await page.waitForTimeout(300);
  await edit("Atlas", "Dune");
  await add("tags");
  await page.keyboard.type("later");
  await page.route("**/v2/metadata", (route) => route.abort());
  const before = patches.length;
  await apply.click();
  await notice.waitFor();
  check("batch: an aborted request reports an unknown result without a retry", (await notice.innerText()).includes("not known") && patches.length === before + 1 && (await form.count()) === 0, await notice.innerText());
  await page.unrouteAll({ behavior: "wait" });
}

// cliSaved is what a view's --saved lists, or the bare command without a name.
function cliSaved(view, name) {
  const run = spawnSync(bin, name === undefined ? [view] : [view, "--saved", name], { cwd: golf, env: serveEnv, encoding: "utf8" });
  return slugsIn(run.stdout);
}

// savedEmbedded: a saved filter and what narrows it, through an item, a
// trip to the host's conversation in mid-edit, and one Save.
async function savedEmbedded(page) {
  const pane = page.locator("#pane-bravo");
  fs.writeFileSync(path.join(bravo, filtersRel), "filters:\n  Lanterns: 'tag:beacon OR tag:other'\ndefaults:\n  roadmap: Lanterns\n");
  await page.goto(`${hostOrigin}/#/c/1`);
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  const three = [...lanterns, "lantern-without-beacon"];
  await filteredTo(pane, three);
  check("embedded: the view opens on its default", (await page.evaluate(() => new URLSearchParams(location.hash.split("?")[1]).get("filter"))) === "tag:beacon OR tag:other");
  await filterBox(pane).click();
  await filterBox(pane).pressSequentially("-gale");
  await hashIs(page, "#/r/7?filter=%28tag%3Abeacon+OR+tag%3Aother%29+-gale");
  await filteredTo(pane, three);
  await shot(page, "bravo-saved");
  await pane.locator(".v2-card", { hasText: "Lantern beacon two" }).locator(".card-link").click();
  await pane.getByRole("button", { name: "edit", exact: true }).click();
  await pane.locator("#editor-body").fill("Blown out in a gale.");
  await page.getByRole("button", { name: "conversation" }).click();
  await hashIs(page, "#/c/1");
  await page.getByRole("button", { name: "Ranger for bravo" }).click();
  await hashIs(page, "#/r/7/i/lantern-beacon-two");
  check("embedded: the edit waited", (await pane.locator("#editor-body").inputValue()) === "Blown out in a gale.");
  await pane.getByRole("button", { name: "save", exact: true }).click();
  await hashIs(page, "#/r/7?filter=%28tag%3Abeacon+OR+tag%3Aother%29+-gale");
  await filteredTo(pane, ["lantern-beacon-one", "lantern-without-beacon"]);
  check(
    "embedded: one Save returns to the saved filter and what narrows it, with fresh results",
    (await pane.locator(".foundation button").textContent()) === "Lanterns" && (await filterBox(pane).inputValue()) === "-gale" && read(bravo, itemRel("lantern-beacon-two")).includes("gale"),
  );
  // fields alone, in each embedded view
  fs.writeFileSync(path.join(bravo, filtersRel), "filters:\n  Lanterns: 'tag:beacon OR tag:other'\n  Compact: '| subsystem tags'\ndefaults:\n  roadmap: Lanterns\n");
  await pane.getByRole("button", { name: "Compact", exact: true }).click();
  await hashIs(page, "#/r/7?filter=%7C+subsystem+tags");
  const lines = () => pane.locator(".v2-card", { hasText: "Staged work" }).locator(".card-fields").innerText();
  await until(async () => (await lines()).trim() === "epic");
  check("embedded: a saved list of fields goes on the line", (await filterBox(pane).inputValue()) === " | subsystem tags" && (await pane.locator(".foundation").count()) === 0 && (await lines()).trim() === "epic", await lines());
  await filterBox(pane).press("Home");
  await filterBox(pane).pressSequentially("tag:epic");
  await hashIs(page, "#/r/7?filter=tag%3Aepic+%7C+subsystem+tags");
  await filteredTo(pane, ["staged-work"]);
  await shot(page, "bravo-layout");
  await pane.getByRole("link", { name: "queue", exact: true }).click();
  await pane.locator("thead").waitFor();
  const heads = async () => (await pane.locator("thead th").allTextContents()).join(" ");
  check("embedded: and leaves the other view's fields alone", await until(async () => (await heads()) === "item tags progress curation"), await heads());
  await pane.getByRole("link", { name: "roadmap", exact: true }).click();
  await filteredTo(pane, ["staged-work"]);
  await pane.getByRole("button", { name: "Lanterns", exact: true }).click();
  await filteredTo(pane, three);
  await filterBox(pane).pressSequentially("-gale");
  await filteredTo(pane, ["lantern-beacon-one", "lantern-without-beacon"]);
  // a filter saved from inside the host
  await pane.getByRole("button", { name: "save", exact: true }).click();
  await pane.getByLabel("save this filter as").fill("Calm");
  await page.keyboard.press("Enter");
  const wrote = await until(() => read(bravo, filtersRel).includes("  Calm: '(tag:beacon OR tag:other) -gale'\n"));
  check("embedded: a save goes through the host's fetch", wrote && (await page.evaluate(() => window.host.log)).some((e) => e.method === "POST" && e.path.endsWith("/v2/filters")));
  await pane.getByRole("button", { name: "Calm menu" }).click();
  await pane.getByRole("menuitem", { name: "remove" }).click();
  check("embedded: and so does a removal", await until(() => !read(bravo, filtersRel).includes("Calm")));
}

// detection: an embedded view whose convention read fails, rejected or
// answered with neither 200 nor 400, shows the failure and a retry and
// opens no shell, so an outage cannot open a v1 project as v2.
async function detection(page) {
  const pane = page.locator("#pane-charlie");
  await page.getByRole("button", { name: "Ranger for charlie" }).click();
  await page.waitForFunction(() => location.hash.startsWith("#/r/9"));
  await page.evaluate(() => {
    window.host.unmount("charlie");
    window.host.failing.charlie = () => Promise.reject(new TypeError("the host is offline"));
  });
  await page.evaluate(() => window.host.remount("charlie"));
  const retry = pane.getByRole("button", { name: "retry" });
  await retry.waitFor();
  const shells = () => pane.locator(".app").count();
  check(
    "detection: a rejected fetch shows the failure and a retry, and no shell",
    (await pane.getByText("ranger could not open charlie: the host is offline").count()) === 1 && (await shells()) === 0,
  );
  await page.evaluate(() => {
    const body = JSON.stringify({ message: "the environment is starting" });
    window.host.failing.charlie = () => Promise.resolve(new Response(body, { status: 503, headers: { "content-type": "application/json" } }));
  });
  await retry.click();
  await pane.getByText("ranger could not open charlie: the environment is starting").waitFor();
  check("detection: a 503 on retry shows its message, and no shell", (await shells()) === 0);
  await page.evaluate(() => delete window.host.failing.charlie);
  await retry.click();
  await pane.locator(".card", { hasText: "Charlie lantern" }).waitFor();
  check("detection: a retry after the outage opens charlie's v1 board", (await pane.locator(".board").count()) === 1 && (await pane.locator(".v2-header").count()) === 0);
}

try {
  await main();
} catch (err) {
  failed++;
  console.log(`FAIL      ${err instanceof Error ? err.stack : err}`);
} finally {
  await browser?.close();
  host.close();
  server.kill();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
