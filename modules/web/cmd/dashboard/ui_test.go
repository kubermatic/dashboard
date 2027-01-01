/*
Copyright 2026 The Kubermatic Kubernetes Platform contributors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func setupDist(t *testing.T, config string, withNewUI bool) {
	t.Helper()

	files := map[string]string{"index.html": "classic", "main.js": "script"}
	if config != "" {
		files["config/config.json"] = config
	}
	if withNewUI {
		files["ui/index.html"] = "new"
		files["ui/assets/app.js"] = "new script"
	}

	dir := t.TempDir()
	for name, content := range files {
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	previous := distDir
	distDir = dir
	t.Cleanup(func() { distDir = previous })
}

func get(path, cookie string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodGet, path, nil)
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: uiCookie, Value: cookie})
	}
	w := httptest.NewRecorder()
	handler(w, r)
	return w
}

func TestSelectedUI(t *testing.T) {
	tests := []struct {
		name     string
		config   string
		cookie   string
		noNewUI  bool
		expected string
	}{
		{name: "no config", expected: "classic"},
		{name: "no config, user picked new", cookie: "new", expected: "new"},
		{name: "setting missing, user picked new", config: `{}`, cookie: "new", expected: "new"},
		{name: "invalid config", config: `{`, expected: "classic"},
		{name: "unknown setting", config: `{"new_ui":"yes"}`, expected: "classic"},
		{name: "optional", config: `{"new_ui":"optional"}`, expected: "classic"},
		{name: "optional, unknown cookie", config: `{"new_ui":"optional"}`, cookie: "x", expected: "classic"},
		{name: "off ignores the user", config: `{"new_ui":"off"}`, cookie: "new", expected: "classic"},
		{name: "default", config: `{"new_ui":"default"}`, expected: "new"},
		{name: "default, user went back", config: `{"new_ui":"default"}`, cookie: "classic", expected: "classic"},
		{name: "image without the new UI", config: `{"new_ui":"default"}`, noNewUI: true, expected: "classic"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setupDist(t, tc.config, !tc.noNewUI)

			for _, path := range []string{"/", "/projects/abc/clusters"} {
				w := get(path, tc.cookie)
				if w.Code != http.StatusOK || w.Body.String() != tc.expected {
					t.Errorf("%s: expected %q, got %d %q", path, tc.expected, w.Code, w.Body.String())
				}
				if got := w.Header().Get("Cache-Control"); got != "no-cache, no-store, must-revalidate" {
					t.Errorf("%s: entry page must not be cached, got %q", path, got)
				}
			}
		})
	}
}

func TestStaticFiles(t *testing.T) {
	setupDist(t, `{"new_ui":"default"}`, true)

	for path, expected := range map[string]string{"/main.js": "script", "/ui/assets/app.js": "new script"} {
		w := get(path, "")
		if w.Body.String() != expected {
			t.Errorf("%s: expected %q, got %q", path, expected, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "" {
			t.Errorf("%s: expected no Cache-Control, got %q", path, got)
		}
	}

	if w := get("/config/config.json", ""); w.Header().Get("Cache-Control") == "" {
		t.Error("config.json must not be cached")
	}
	if w := get("/ui/", ""); w.Code != http.StatusNotFound {
		t.Errorf("directories must not be listed, got %d", w.Code)
	}
}
