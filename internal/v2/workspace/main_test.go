package workspace

import (
	"os"
	"testing"
)

// TestMain points the operator's config directory at an empty one, so the
// shared metadata.yaml of whoever runs the tests cannot supply a field.
func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "ranger-config-")
	if err != nil {
		panic(err)
	}
	os.Setenv("XDG_CONFIG_HOME", dir)
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}
