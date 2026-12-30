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

import {render} from '@testing-library/react';
import {readFileSync} from 'node:fs';
import type {ReactElement} from 'react';
import {RouterProvider, createMemoryRouter} from 'react-router';
import {createQueryClient} from '@/api/query';
import {AppProviders} from '@/app';
import type {GlobalSettings} from '@/api/generated';
import type {Config, UserGroupConfig, VersionInfo} from '@/config/config';
import {ADMIN_SETTINGS} from '@/data/settings';
import {routes} from '@/router';

// The file that is delivered with the product, so that the tests notice changes to it.
const groups = JSON.parse(readFileSync('../web/src/assets/config/userGroupConfig.json', 'utf8')) as UserGroupConfig;

/** Opens a page of the real application. Requests go to the mock server. */
export function openPage(
  path: string,
  {settings, config = {}, version = {}}: {settings?: GlobalSettings; config?: Config; version?: VersionInfo} = {},
): ReturnType<typeof createMemoryRouter> {
  // See isAuthenticated: a readable token counts as a session.
  document.cookie = 'token=test; path=/';
  const queryClient = createQueryClient(() => false);
  // They arrive over a WebSocket in the real application.
  queryClient.setQueryData(ADMIN_SETTINGS, settings);
  const router = createMemoryRouter(routes, {initialEntries: [path]});
  render(
    <AppProviders config={{config, groups, version}} queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

/** Renders a part of a page, with everything that the application provides. */
export function renderPart(
  element: ReactElement,
  {settings, config = {}, version = {}}: Parameters<typeof openPage>[1] = {},
): void {
  const queryClient = createQueryClient(() => false);
  queryClient.setQueryData(ADMIN_SETTINGS, settings);
  render(
    <AppProviders config={{config, groups, version}} queryClient={queryClient}>
      <RouterProvider router={createMemoryRouter([{path: '*', element}])} />
    </AppProviders>,
  );
}
