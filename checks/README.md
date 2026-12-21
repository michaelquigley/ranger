# browser checks

`embed.mjs` exercises the built embedded module, `ui/dist/embed/`, the way a host such as mega uses it, independently of mega. `make checks` builds the frontend, installs Playwright here and runs it. `make test` never runs it, because it needs a browser and takes about two minutes.

```sh
make checks                               # or, with ui/dist already built:
npm --prefix checks install && node checks/embed.mjs
```

It builds a scratch binary from the working tree with `go build` and never installs one. It makes three disposable git checkouts: `alpha` (v1, the server's default), `bravo` (v2) and `charlie` (v1). `ranger serve --config` serves them from a config in scratch, so the operator's own daemon and config are untouched. The scratch directory is left in place and printed, with `serve.log` inside.

Before any page opens, the check runs `serve` from the command line. It checks that `--project` with `--config` refuses, that a missing `--project` directory refuses, and that discovery works upward from relative and absolute subdirectories and from the working directory. It checks that an explicit `--port` overrides the config's port and that the config's port applies without one. Then it edits the config under the running server to add a project with a missing root, change the port, break the file and restore it. Each step reads the project index. The added project must show as unavailable there, the listener must stay put, and the broken file must fail the index request until the good save.

The test host is `host.html`, served by the script beside a proxy. It plays mega's part. It has the nine palette and face variables in a light and a dark palette, and rules on names Ranger also uses (`.app`, `header`, `h2`, `button`, `.card`). Each project gets a mega-style id and its own module URL under `/ranger/{id}/`. Its prefix is `#/r/{id}`, and a navigator switches between a conversation and each project's pane. The supplied `fetch` logs each request and adds a header. A function the check sets in `host.failing` answers in its place, as an unavailable environment would. It is given the request and the host's own send, so it can pass reads through and fail only a write. The host also records every unhandled promise rejection. The proxy passes only the embedded build, that project's API requests carrying the header, and that project's `/future/` and `/roadmap/` files. It refuses anything else and counts it as a violation. For each kind of window and document listener Ranger adds, and React's document `selectionchange`, the host also keeps adds less removes. A remove of the wrong callback would still balance, so this is not a live count. The final checks on API requests and the project index see only what reached the proxy.

The steps cover standalone Ranger before and after, bravo's v2 shell and charlie's v1 board. In the embedded views they search, filter, use Back and open a link in a new tab. They save and reopen a named search, save edits and check that only the intended checkout changed. They check conflict refusal, hide and show an unfinished edit, check polling while hidden, and check palette inheritance and style isolation. Then they unmount and remount, comparing reads and listener balances. Next, bravo's moves lose their answers. A state drag and a placement each fail with a real rejected fetch to a refused port, once before the move leaves the host and once after Ranger has made it. The view must say the outcome is not known, drop the optimistic placement, agree with the checkout, send each move at most once, and leave no unhandled rejection. A later drag with the host restored must still go through. An HTTP error would take Ranger's ordinary fault path, so these steps need the rejection. Last, charlie's convention read fails, rejected and then with a 503, and the view shows a retry and no shell until a retry after the outage opens the board. `OBSERVED` lines are measurements, not pass/fail steps.

`RANGER_CHECK_PORT` (default 18610) is Ranger's port; the host takes the next, and the command-line steps the two after that. `RANGER_CHECKS_DIR` (default the system temp directory) holds the scratch directories. Playwright's Chromium is the default browser. To run the pages in Gecko, as LibreWolf does, install Playwright's Firefox into scratch, leaving the shared browser cache alone:

```sh
(cd checks && PLAYWRIGHT_BROWSERS_PATH=/tmp/ranger-pw npx playwright install firefox)
PLAYWRIGHT_BROWSERS_PATH=/tmp/ranger-pw RANGER_CHECK_BROWSER=firefox node checks/embed.mjs
```
