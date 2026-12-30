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

import {screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it} from 'vitest';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';

it('shows the admin navigation in the admin panel', async () => {
  server.use(signedInAs({...ME, isAdmin: true}));
  const router = openPage('/settings/limits', {settings: {}});
  const navigation = within(await screen.findByRole('navigation', {name: 'Admin navigation'}));
  // Only the group of the current page is open.
  expect(navigation.getByRole('button', {name: 'Interface'})).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Manage Resources', 'Monitoring', 'Users']) {
    await userEvent.click(navigation.getByRole('button', {name, expanded: false}));
  }
  expect(navigation.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(
    [
      ...['defaults', 'limits', 'customization', 'announcements'],
      ...['seeds', 'datacenters', 'presets', 'applications', 'backupdestinations', 'quotas', 'opa', 'kyvernopolicies'],
      ...['rulegroups', 'metering'],
      ...['accounts', 'administrators', 'globalviewers'],
    ]
      .map(view => `/settings/${view}`)
      .concat('/projects'),
  );
  expect(navigation.getByRole('link', {name: 'Limits'})).toHaveAttribute('aria-current', 'page');
  expect(navigation.getByRole('link', {name: 'Datacenters'})).toHaveAttribute('id', 'km-nav-item-dc');

  await userEvent.click(navigation.getByRole('link', {name: 'Customization'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/settings/customization'));
  await userEvent.click(navigation.getByRole('link', {name: 'Back to projects'}));
  expect(await screen.findByRole('heading', {name: 'Projects'})).toBeInTheDocument();
  expect(screen.queryByRole('navigation', {name: 'Admin navigation'})).not.toBeInTheDocument();
});

it.each([{}, {isGlobalViewer: true}])('sends other users to the projects, %o', async user => {
  server.use(signedInAs({...ME, ...user}));
  const router = openPage('/settings/administrators');
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects'));
});
