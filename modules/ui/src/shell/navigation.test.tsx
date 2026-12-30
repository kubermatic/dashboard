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
import {beforeEach, expect, it} from 'vitest';
import {openPage} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';

beforeEach(() => answer({'/api/v1/dc': []}));

const menu = async () => within(await screen.findByRole('navigation', {name: 'Project navigation'}));

it('folds the groups of the menu', async () => {
  openPage('/projects/p1/members');
  const navigation = await menu();
  const access = navigation.getByRole('button', {name: 'Access'});
  expect(access).toHaveAttribute('id', 'km-side-nav-field-Access');
  expect(await navigation.findByRole('link', {name: 'Members'})).toHaveAttribute('aria-current', 'page');
  // This group is always open at first.
  expect(navigation.getByRole('link', {name: 'Clusters'})).toBeInTheDocument();

  await userEvent.click(access);
  expect(navigation.queryByRole('link', {name: 'Members'})).not.toBeInTheDocument();
  await userEvent.click(access);
  expect(navigation.getByRole('link', {name: 'Members'})).toBeInTheDocument();
});

it('collapses the menu to icons, which open the pages of a group', async () => {
  const sent = record('patch', '/api/v1/me/settings', {collapseSidenav: true});
  const router = openPage('/projects/p1/clusters');
  await menu();
  await userEvent.click(screen.getByRole('button', {name: 'Collapse sidebar'}));
  await waitFor(() => expect(sent.map(({body}) => body)).toEqual([{collapseSidenav: true}]));

  await userEvent.click((await menu()).getByRole('button', {name: 'Access'}));
  await userEvent.click(await screen.findByRole('menuitem', {name: 'Members'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/members'));
  await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
});

it('starts collapsed when the user has left it like that', async () => {
  server.use(signedInAs({...ME, userSettings: {collapseSidenav: true}}));
  openPage('/projects/p1/clusters');
  expect(await screen.findByRole('button', {name: 'Expand sidebar'})).toBeInTheDocument();
});
