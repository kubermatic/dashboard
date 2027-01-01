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

import {afterEach, beforeEach, expect, it, vi} from 'vitest';

const HOUR = 3_600_000;
const answers = vi.fn<() => Promise<Response>>();
let session: typeof import('./session');

const validFor = (duration: number): Response =>
  Response.json({expires_at: Math.floor((Date.now() + duration) / 1000)});

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', answers);
  document.cookie = 'token=; max-age=0; path=/';
  vi.resetModules();
  session = await import('./session');
  answers.mockResolvedValueOnce(validFor(HOUR));
  await session.initSession();
  expect(session.isAuthenticated()).toBe(true);
  answers.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  answers.mockReset();
});

it.each<[string, () => Promise<Response>]>([
  ['the network is down', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['the API has a problem', () => Promise.resolve(new Response(null, {status: 503}))],
])('keeps the session and tries again when %s', async (_, fail) => {
  answers.mockImplementation(fail);
  // The computer was asleep until after the end of the session.
  vi.setSystemTime(Date.now() + 2 * HOUR);
  await vi.advanceTimersByTimeAsync(HOUR);
  expect(answers.mock.calls.length).toBeGreaterThan(1);
  expect(session.isAuthenticated()).toBe(true);

  answers.mockClear();
  answers.mockImplementation(() => Promise.resolve(validFor(HOUR)));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(answers).toHaveBeenCalledOnce();
  expect(session.isAuthenticated()).toBe(true);
});

it.each([401, 403])('ends the session when the API refuses to renew it with %i', async status => {
  answers.mockResolvedValue(new Response(null, {status}));
  expect(await session.refreshSession()).toBe('rejected');
  expect(session.isAuthenticated()).toBe(false);
  await vi.advanceTimersByTimeAsync(2 * HOUR);
  expect(answers).toHaveBeenCalledOnce();
});
