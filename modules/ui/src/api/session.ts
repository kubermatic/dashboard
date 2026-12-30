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

const REFRESH_BUFFER_MS = 60_000;
// Browsers fire timers with a longer delay immediately.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

let expiresAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let pendingRefresh: Promise<boolean> | undefined;

/** Finds out whether the user is signed in. The session cookie itself is not readable. */
export async function initSession(): Promise<void> {
  const response = await fetch('/api/v2/auth/status').catch(() => undefined);
  await store(response);
  if (expiresAt - Date.now() <= REFRESH_BUFFER_MS) {
    await refreshSession();
  }
}

export function isAuthenticated(): boolean {
  // End-to-end tests use a readable token cookie instead of a real session.
  return Date.now() < expiresAt || /(^|;\s*)token=[^;]/.test(document.cookie);
}

/** Renews the session. Simultaneous callers share one request. */
export function refreshSession(): Promise<boolean> {
  pendingRefresh ??= fetch('/api/v2/auth/refresh', {method: 'POST'})
    .catch(() => undefined)
    .then(store)
    .finally(() => (pendingRefresh = undefined));
  return pendingRefresh;
}

export function loginUrl(): string {
  return `/api/v2/auth/login?origin=${encodeURIComponent(window.location.origin)}`;
}

export async function logout(): Promise<void> {
  clearTimeout(timer);
  const origin = encodeURIComponent(window.location.origin);
  const response = await fetch(`/api/v2/auth/logout?origin=${origin}`, {method: 'POST'}).catch(() => undefined);
  if (response?.ok) {
    const {redirect} = (await response.json()) as {redirect: string};
    window.location.assign(redirect);
  }
}

async function store(response?: Response): Promise<boolean> {
  const body = response?.ok ? ((await response.json().catch(() => undefined)) as {expires_at?: number}) : undefined;
  expiresAt = (body?.expires_at ?? 0) * 1000;
  clearTimeout(timer);
  const delay = expiresAt - Date.now() - REFRESH_BUFFER_MS;
  if (delay > 0) {
    timer = setTimeout(() => void refreshSession(), Math.min(delay, MAX_TIMEOUT_MS));
  }
  return expiresAt > Date.now();
}
