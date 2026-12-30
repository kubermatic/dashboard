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
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
)

// distDir is the directory with the built UIs. It is a variable so that tests can replace it.
var distDir = "./dist"

// uiCookie stores which UI the user picked.
const uiCookie = "kkp-ui"

const (
	uiClassic = "classic"
	uiNew     = "new"
)

// newUIMode is the "new_ui" setting in config.json.
type newUIMode string

const (
	// newUIOff always serves the classic UI.
	newUIOff newUIMode = "off"
	// newUIOptional serves the classic UI, unless the user picked the new one.
	newUIOptional newUIMode = "optional"
	// newUIDefault serves the new UI, unless the user picked the classic one.
	newUIDefault newUIMode = "default"
)

// indexFile returns the entry page of the UI that should answer the request.
func indexFile(r *http.Request) string {
	classicIndex := filepath.Join(distDir, "index.html")
	newIndex := filepath.Join(distDir, "ui", "index.html")

	if selectUI(readNewUIMode(), r) != uiNew {
		return classicIndex
	}

	// Custom images may not contain the new UI.
	if _, err := os.Stat(newIndex); err != nil {
		return classicIndex
	}

	return newIndex
}

func selectUI(mode newUIMode, r *http.Request) string {
	choice := ""
	if cookie, err := r.Cookie(uiCookie); err == nil {
		choice = cookie.Value
	}

	switch mode {
	case newUIOff:
		return uiClassic
	case newUIDefault:
		if choice == uiClassic {
			return uiClassic
		}
		return uiNew
	default:
		if choice == uiNew {
			return uiNew
		}
		return uiClassic
	}
}

// readNewUIMode reads the setting on every call, because the mounted config can change at runtime.
// A missing, unreadable or unknown setting means optional, which keeps the classic UI as the default.
func readNewUIMode() newUIMode {
	content, err := os.ReadFile(filepath.Join(distDir, "config", "config.json"))
	if err != nil {
		return newUIOptional
	}

	config := struct {
		NewUI newUIMode `json:"new_ui"`
	}{}
	if err := json.Unmarshal(content, &config); err != nil {
		return newUIOptional
	}

	switch config.NewUI {
	case newUIOff, newUIDefault:
		return config.NewUI
	default:
		return newUIOptional
	}
}
