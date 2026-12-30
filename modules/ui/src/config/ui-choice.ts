// Copyright 2026 The Kubermatic Kubernetes Platform contributors.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/** Must match uiCookie in modules/web/cmd/dashboard/ui.go. */
const UI_COOKIE = 'kkp-ui';

/** Opens the current page in the classic UI and keeps that choice for later visits. */
export function openClassicUI(): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${UI_COOKIE}=classic; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  window.location.reload();
}
