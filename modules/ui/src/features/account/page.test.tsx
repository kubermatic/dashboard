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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {expect, it} from 'vitest';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';

function recordPatches(): unknown[] {
  const patches: unknown[] = [];
  server.use(
    http.patch('*/api/v1/me/settings', async ({request}) => {
      const patch = (await request.json()) as object;
      patches.push(patch);
      return HttpResponse.json(patch);
    }),
  );
  return patches;
}

it('saves each preference on its own', async () => {
  const patches = recordPatches();
  openPage('/account');
  await userEvent.click(await screen.findByRole('button', {name: 'Clusters'}));
  await waitFor(() => expect(patches).toEqual([{useClustersView: true}]));
  await userEvent.click(screen.getByRole('combobox', {name: 'Default Project'}));
  await userEvent.click(await screen.findByRole('option', {name: 'Shop'}));
  await waitFor(() => expect(patches).toContainEqual({selectedProjectID: 'p1'}));
});

it('shows the groups of the user', async () => {
  server.use(signedInAs({...ME, groups: ['admins', 'developers']}));
  openPage('/account');
  expect(await screen.findByText('developers')).toBeInTheDocument();
  expect(screen.queryByText(/No OIDC groups/)).not.toBeInTheDocument();
});

it('offers the themes of the installation and applies their colours', async () => {
  const patches = recordPatches();
  openPage('/account', {
    config: {themes: [{name: 'night', displayName: 'Night', isDark: true, colors: {primary: '#123456'}}]},
  });
  await userEvent.click(await screen.findByRole('button', {name: 'Night'}));
  await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
  expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#123456');
  await userEvent.click(screen.getByRole('button', {name: 'System'}));
  await waitFor(() => expect(patches).toEqual([{selectedTheme: 'night'}, {selectedTheme: null}]));
});

it('hides the theme choice when a theme is enforced', async () => {
  openPage('/account', {config: {enforced_theme: 'dark'}});
  expect(await screen.findByText('Items per page')).toBeInTheDocument();
  expect(screen.queryByRole('group', {name: 'Theme'})).not.toBeInTheDocument();
  expect(document.documentElement).toHaveClass('dark');
});

it('opens the default project after the login, on the chosen page', async () => {
  server.use(signedInAs({...ME, userSettings: {selectedProjectID: 'p1'}}));
  const router = openPage('/projects');
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/overview'));
  await router.navigate('/projects');
  expect(await screen.findByRole('heading', {name: 'Projects'})).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/projects');
});
