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

import {http, HttpResponse} from 'msw';
import type {GlobalSettings} from '@/api/generated';
import {applyMergePatch} from '@/lib/merge-patch';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';

export const openAdminPage = (path: string, settings: GlobalSettings = {}): ReturnType<typeof openPage> => {
  server.use(signedInAs({...ME, isAdmin: true}));
  return openPage(path, {settings});
};

/** Answers like the API, and returns the bodies of all patches. */
export function recordSettings(settings: GlobalSettings = {}): GlobalSettings[] {
  const patches: GlobalSettings[] = [];
  let current: object = settings;
  server.use(
    http.patch('*/api/v1/admin/settings', async ({request}) => {
      const patch = (await request.json()) as object;
      patches.push(patch);
      current = applyMergePatch(current, patch);
      return HttpResponse.json(current);
    }),
  );
  return patches;
}
