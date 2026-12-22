---
title: the daemon
created: 2026-07-21
---

# the daemon

`ranger daemon` is the resident serving story: a tray process that knows every root the operator cares about, serves all of them from one HTTP server on `127.0.0.1:{port}`, and opens browser windows on request. The daemon reads each root using its detected convention, including availability checks and Git status in the project index. It shares the single read-only status command and both asset routes with `ranger serve`. Operator gestures use the same v1 guards and surgical file edits.

## the config

The daemon reads `~/.config/ranger/config.yaml` (dd-bound, read-only — ranger never writes its own config; the operator's editor is the config surface):

```yaml
projects:
  - root: ~/Repos/q/products/ranger
  - root: ~/Repos/q/products/archive
default: ranger
port: 4114
```

Each `root` is a repository directory. Ranger reads v1 roadmaps from `docs/future/roadmap/` and recognizes v2 projects by `docs/future/.ranger/version.yaml`. When `docs/future` is a link to another checkout, the root stays the code checkout, which keeps the project's name, and the roadmap is read and written in the link's destination ([workspace-and-cli.md](workspace-and-cli.md#a-linked-docsfuture)). A link that cannot be followed makes only that project unavailable, and the next request after it is repaired recovers. A project's name defaults to the slug of its root's basename (`My Repo` → `my-repo`, the same ASCII-mechanical rule item filenames live by), overridable with an explicit `name:` for the rare collision. Because names are slug-shaped, they drop into `/p/{name}`, the API's `{project}` segment, and `/roadmap/{name}/…` verbatim — no project segment has an encoding rule. A v2 item page encodes its own segment, the item's directory name, which need not be slug-shaped. `default:` names the project the bare board URL lands on (absent, the first entry); `port:` is the listen port (absent, 4114; an explicit `--port` flag wins — cobra's `Changed`, not a zero-value check).

Normalization is fail-loud at load: an absent or empty `projects` list, a root still relative after `~` expansion (a tray daemon's cwd is whatever the desktop session felt like), a basename that slugifies to nothing, a `name:` that isn't slug-shaped, duplicate names, or a `default:` naming no configured project — each is a load error naming the fix. There is no discovery, no registration gesture, no auto-detection: the config is a hand-edited file, judgment-gated by the same editor-and-eyes discipline as everything else in the practice.

The daemon reads the config fresh on every request that looks up or lists projects — the project index, every API call under `/projects/{project}`, and the `/roadmap/` and `/future/` asset routes — the same fresh-from-disk discipline as every other read in the system, so an edit takes effect on the next such request, no restart. The page itself and the embedded module under `/embed/` are served without reading the config, so they still answer while the config is broken. A mid-flight edit that breaks the file doesn't kill the daemon: requests that look up or list projects fail plainly with the parse error until the next good save heals it. The one carve-out is `port:` — the listener binds once at bootstrap, so a port change requires a restart, and the tray's board URL comes from the bound listener's address, never from a config re-read.

## the tray

dfw's tray mode (`dfw/tray` — deliberately not the webview, so the binary keeps building without CGO or native webview headers), with the binoculars mark as the icon — a tray-simplified variant of the favicon drawing (`cmd/ranger/tray-icon.svg` beside its rendered `tray-icon.png`, `go:embed`ded): light monochrome to sit with the panel's symbolic icons, hinge ring and highlight arcs dropped since they melt below 24px, rendered at 128px so the panel's downscale stays smooth. The menu is minimal: **open board** — the operator's default browser at the board URL (`xdg-open` on linux; `rundll32.exe url.dll,FileProtocolHandler` on windows, where the entry point is part of the argv) — and dfw's built-in quit. Opening is not window management: the daemon fires the URL and the browser does the rest. Multiple windows are expected and free — every window is a browser tab pointed at a project URL, navigating independently through the selector; the daemon neither knows nor cares how many exist.

## the desktop entry

`ranger desktop integrate` installs the linux launcher surface: a FreeDesktop entry (under `$XDG_DATA_HOME/applications`, defaulting to `~/.local/share/applications`) whose `Exec` launches `ranger daemon` from the resolved binary path, plus the brand-blue mark rendered into the hicolor icon theme at 32/48/192/512 — committed PNGs from `favicon.svg`, embedded in the binary, so a plain `go build` carries them. The id is `com.michaelquigley.ranger` — reverse-DNS, matching the tray AppID, so a user-level `ranger.desktop` never shadows the ranger file manager's system entry on machines that carry it. No `StartupWMClass`: the browser owns every window, so there is no ranger-owned window to match. `ranger desktop remove` deletes exactly the files integrate installs, silently skipping any already gone.

## error by tier

Recorded deliberately; a failure handled at the wrong tier is a review finding.

- **Daemon bootstrap** — an unreadable, invalid, or missing config, an unbindable port: fail-fast at startup, the message naming the path and the fix. These are the daemon's own preconditions.
- **Config under a running daemon** — an edit that breaks the file: the daemon stays resident, requests that look up or list projects fail plainly with the parse error, the next good save heals on the next such request. Never a crash, never a cached last-good masquerading as current.
- **Project roots** — a missing or unreadable roadmap directory, an unreadable order.yaml, a legacy order.yaml that cannot be migrated into `.ranger/`: *not* fatal, not at startup (root health never gates bootstrap) and not later. The project degrades — flagged in the index with its error, board requests returning the repository error plainly — and recovers on the next request after the root heals, because every load is a fresh read and the daemon holds no snapshot. Every gesture against a degraded project refuses before any byte is written — capture included, via a fresh-load preflight, since capture is otherwise the one mutation that never reads the repository first and would silently recreate the roadmap in a dead tree. A daemon with six roots never dies because one repo moved.
- **Ad-hoc serve** — fail-fast on a bad repository at startup: one root is the whole point of the process; degradation has nothing to degrade to. `serve --config` takes the daemon's tiers instead: a bad config fails at startup, and project roots degrade per request.
- **Items within a healthy project** — unchanged: a bad item is a flagged card, never a failed board.

## serve, without the tray

`ranger serve` runs the server in the foreground, without a tray, in one of two modes. Both bind once, so the port stays fixed for the life of the process, and both bind before announcing: the startup line names the listener's actual address, so with `--config` and `--port 0` it reports the port the system chose. One server implementation, two entry commands, no divergence to maintain.

- **One project.** `--project <directory>` (default `.`) names where discovery starts. A relative path resolves against the working directory. Anything that is not an existing directory refuses before discovery, so a typo never walks upward into some other repository. From there, discovery walks upward exactly as it does from the working directory. Ranger serves the v1 board for v1 projects, and the v2 UI, the v2 API and the future assets for v2 projects. Under the covers this is the daemon's server with a synthesized one-project config from the discovered root, built through the *same* normalization the file-backed loader runs, so the name grammar holds. It fails fast at startup.
- **A config's projects.** `--config <file>` serves every project in a file of the daemon's format, through the daemon's own bootstrap: the same validation and fail-fast on a bad file, the same reload on each request that looks up or lists projects, the same per-project availability. There is no discovery and the daemon's default config path is not consulted. A relative `--config` resolves against the working directory, and the roots inside it must still be absolute. This is the daemon's serving without the tray, for hosts such as mega and for headless use.

`--project` and `--config` are mutually exclusive, but only when `--project` is on the command line; its default never conflicts. An explicit `--port` overrides the config's `port:` in config mode, as it does for the daemon.

`--announce-json`, in either mode, is for a host that launches serve as a child process and needs the address it bound. Once the listener has bound, serve writes exactly one newline-terminated line to stdout, a compact JSON object: `url` is the listener's `http://127.0.0.1:{port}`, and `build` is `push/build`'s version string, `v0.1.x [developer build]` for an unstamped build. The keys come out sorted, so `build` precedes `url`. Stdout carries nothing else for the life of the process. Logging, verbose output and the shutdown line go to stderr, as does the error from a failed startup, which exits nonzero with no announcement. The announcement means the listener is bound, not that every project is available; a host reads the project index for that. The logger takes its format from whether stdout is a terminal, so with stdout piped to a host, the stderr logs default to JSON lines unless `DL_USE_JSON` overrides it. Without the flag, serve logs to stdout as it always has.

Port collision between a running daemon and an ad-hoc serve is handled by nobody: the bind fails, the error says so plainly, the operator picks another port. No single-instance enforcement, no port scanning.

## deliberately not

- **Webview windows** — the browser is the window manager; dfw's `SpawnWindow` hook stays unset, keeping the CGO cost dfw's tray/webview split exists to avoid. Revisit only if browser chrome becomes a felt friction.
- **Root discovery / registration gestures** — the config file is enough until the project list churns often enough to make hand-editing a felt cost. It hasn't yet.
- **Single-instance enforcement** — dfw omits it on principle; the bind error is honest and the operator is one person.
- **Tray-menu per-project entries** — the menu opens *the board*; the selector owns project choice. Revisit if tray-to-specific-project turns out to be a real reach-for.
- **macOS** — dfw defers it; ranger inherits the deferral.
