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
const RETRY_DELAY_MS = 10_000;
// Browsers fire timers with a longer delay immediately.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * What a refresh has led to. It fails without an answer of the API, for example while the network is down. The session
 * may still be valid then.
 */
type RefreshResult = 'renewed' | 'rejected' | 'failed';

/** 0 when nobody is signed in. */
let expiresAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let pendingRefresh: Promise<RefreshResult> | undefined;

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
  // A session that has expired counts until the API refuses to renew it, for example after the computer was asleep.
  return expiresAt > 0 || /(^|;\s*)token=[^;]/.test(document.cookie);
}

/** Renews the session. Simultaneous callers share one request. */
export function refreshSession(): Promise<RefreshResult> {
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

async function store(response?: Response): Promise<RefreshResult> {
  const body = response?.ok
    ? ((await response.json().catch(() => undefined)) as {expires_at?: number} | undefined)
    : undefined;
  const isRejected = response?.status === 401 || response?.status === 403;
  clearTimeout(timer);
  if (!body && !isRejected) {
    if (expiresAt > 0) {
      refreshAfter(RETRY_DELAY_MS);
    }
    return 'failed';
  }
  const next = (body?.expires_at ?? 0) * 1000;
  expiresAt = next > Date.now() ? next : 0;
  const delay = expiresAt - Date.now() - REFRESH_BUFFER_MS;
  if (delay > 0) {
    refreshAfter(delay);
  }
  return expiresAt > 0 ? 'renewed' : 'rejected';
}

function refreshAfter(delay: number): void {
  timer = setTimeout(() => void refreshSession(), Math.min(delay, MAX_TIMEOUT_MS));
}
