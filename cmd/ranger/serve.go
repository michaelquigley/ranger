package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/michaelquigley/df/dd"
	"github.com/michaelquigley/df/dl"
	"github.com/michaelquigley/push/build"
	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
	"github.com/michaelquigley/ranger/internal/server"
	"github.com/michaelquigley/ranger/internal/workspace"
	"github.com/michaelquigley/ranger/ui"
	"github.com/spf13/cobra"
)

// newServeCmd runs the localhost server in the foreground, without a
// tray, over one project discovered upward from --project or over every
// project in a --config file. one project fails fast on a bad repository;
// a config's projects degrade per request, as the daemon's do.
// --announce-json is for a host that launches serve as a child: stdout
// carries one JSON line once the listener has bound, and nothing else.
func newServeCmd() *cobra.Command {
	var port int
	var project, configPath string
	var announce bool
	cmd := &cobra.Command{
		Use:   "serve",
		Short: "run a localhost server for one discovered project or a config's projects",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			if announce {
				// before anything can log: dl writes to stdout by default.
				verbose, _ := cmd.Flags().GetBool("verbose")
				dl.Init(logOptions(verbose).SetOutput(os.Stderr))
			}
			// an empty value, often an unset shell variable, would
			// otherwise fall back to the working directory.
			for name, value := range map[string]string{"project": project, "config": configPath} {
				if cmd.Flags().Changed(name) && value == "" {
					return fmt.Errorf("--%s is empty", name)
				}
			}
			bound, mux, banner, err := servePlan(project, configPath, port, cmd.Flags().Changed("port"))
			if err != nil {
				return err
			}
			return listen(bound, mux, banner, announce)
		},
	}
	cmd.Flags().IntVar(&port, "port", config.DefaultPort, "listen port on 127.0.0.1 (overrides a config's port)")
	cmd.Flags().StringVar(&project, "project", ".", "directory to discover the project from, upward")
	cmd.Flags().StringVar(&configPath, "config", "", "serve every project in this config file, in the daemon's format")
	cmd.Flags().BoolVar(&announce, "announce-json", false, "after binding, print one JSON line with the url and build to stdout; logs go to stderr")
	// cobra counts only flags set on the command line, so the default
	// --project never conflicts with --config.
	cmd.MarkFlagsMutuallyExclusive("project", "config")
	return cmd
}

// servePlan resolves serve's two modes into the port to bind, the mux and
// the banner. the port is decided here, once, from the bootstrap config:
// a later port: edit to a config file never moves the listener.
func servePlan(project, configPath string, port int, portChanged bool) (int, http.Handler, string, error) {
	if configPath != "" {
		cfg, mux, err := configBootstrap(configPath, "server")
		if err != nil {
			return 0, nil, "", err
		}
		return resolvePort(cfg, port, portChanged), mux, fmt.Sprintf("serving %d projects from %s", len(cfg.Projects), configPath), nil
	}
	root, err := discoverFrom(project)
	if err != nil {
		return 0, nil, "", err
	}
	cfg, mux, err := serveBootstrap(root, port)
	if err != nil {
		return 0, nil, "", err
	}
	return cfg.Port, mux, fmt.Sprintf("serving %s", root), nil
}

// discoverFrom discovers the root upward from dir, as every other command
// does from the working directory. dir is checked as supplied, before it
// is resolved and cleaned, so a typo such as missing/.. refuses rather
// than collapsing to the working directory.
func discoverFrom(dir string) (string, error) {
	info, err := os.Stat(dir)
	if err != nil {
		return "", fmt.Errorf("--project %s: %w", dir, err)
	}
	if !info.IsDir() {
		return "", fmt.Errorf("--project %s: not a directory", dir)
	}
	abs, err := filepath.Abs(dir)
	if err != nil {
		return "", err
	}
	return workspace.DiscoverRoot(abs), nil
}

// serveBootstrap synthesizes the one-project config over root and builds
// the shared mux, failing fast on a bad repository — one root is the whole
// point of the process; degradation has nothing to degrade to.
func serveBootstrap(root string, port int) (*config.Config, http.Handler, error) {
	cfg, err := config.New(root, port)
	if err != nil {
		return nil, nil, err
	}
	projects := server.NewProjects(func() (*config.Config, error) { return cfg, nil })
	project, err := projects.Resolve(cfg.Default)
	if err != nil {
		return nil, nil, err
	}
	if err := project.LoadForAvailability(); err != nil {
		return nil, nil, err
	}
	mux, err := buildMux(projects)
	if err != nil {
		return nil, nil, err
	}
	return cfg, mux, nil
}

// buildMux assembles the one server surface serve and the daemon share:
// the ogen API, project-scoped roadmap and future assets, and the SPA.
func buildMux(projects *server.Projects) (http.Handler, error) {
	apiServer, err := api.NewServer(server.NewServer(projects), api.WithPathPrefix("/api/v1"))
	if err != nil {
		return nil, err
	}
	mux := http.NewServeMux()
	mux.Handle("/roadmap/", http.StripPrefix("/roadmap/", server.ProjectAssets(projects)))
	mux.Handle("/future/", http.StripPrefix("/future/", server.FutureAssets(projects)))
	mux.Handle("/", ui.Middleware(apiServer))
	return mux, nil
}

// listen binds 127.0.0.1:port, announces the bound address and serves
// until a signal lands; the bind error surfaces plainly — nobody retries
// or scans. the banner names the listener's address, so --port 0 prints
// the port the system chose. with announce, the same url also goes to
// stdout as the one JSON line a host waits for; a failed bind returns
// before it.
func listen(port int, handler http.Handler, banner string, announce bool) error {
	listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", fmt.Sprintf("%d", port)))
	if err != nil {
		return err
	}
	url := "http://" + listener.Addr().String()
	httpServer := &http.Server{Handler: handler}
	dl.Infof("%s at %s", banner, url)
	if announce {
		if err := announceJSON(os.Stdout, url); err != nil {
			listener.Close()
			return err
		}
	}

	errCh := make(chan error, 1)
	go func() {
		errCh <- httpServer.Serve(listener)
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	select {
	case err := <-errCh:
		return err
	case sig := <-sigCh:
		dl.Infof("%v; shutting down", sig)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return httpServer.Shutdown(ctx)
	}
}

// announcement is the one line serve --announce-json writes to stdout.
type announcement struct {
	URL   string `dd:"url"`
	Build string `dd:"build"`
}

// announceJSON writes the announcement as a single newline-terminated
// line. dd indents its JSON, so the bytes are compacted onto one line;
// its keys come out sorted, build before url.
func announceJSON(w io.Writer, url string) error {
	data, err := dd.UnbindJSON(announcement{URL: url, Build: build.String()})
	if err != nil {
		return err
	}
	var line bytes.Buffer
	if err := json.Compact(&line, data); err != nil {
		return err
	}
	line.WriteByte('\n')
	_, err = w.Write(line.Bytes())
	return err
}
