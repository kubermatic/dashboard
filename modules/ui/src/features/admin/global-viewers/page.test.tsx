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
import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it} from 'vitest';
import type {Admin, User} from '@/api/generated';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

let users: User[];
let bodies: Admin[];

beforeEach(() => {
  bodies = [];
  users = [
    {id: '1', name: 'Kim', email: 'kim@example.com', isAdmin: true},
    {id: '2', name: 'Alex', email: 'alex@example.com', isGlobalViewer: true},
  ];
  server.use(
    http.get('*/api/v2/users', () => HttpResponse.json(users)),
    http.put('*/api/v1/admin', async ({request}) => {
      const body = (await request.json()) as Admin;
      bodies.push(body);
      users = users.map(user => (user.email === body.email ? {...user, ...body} : user));
      return HttpResponse.json({...body, name: users.find(({email}) => email === body.email)?.name});
    }),
  );
});

it('adds a global viewer', async () => {
  openAdminPage('/settings/globalviewers');
  expect(await screen.findByRole('cell', {name: 'Alex'})).toBeInTheDocument();
  expect(screen.queryByRole('cell', {name: 'Kim'})).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', {name: 'Add Global Viewer'}));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.type(dialog.getByLabelText(/Email/), 'kim@example.com');
  await userEvent.click(dialog.getByRole('button', {name: 'Add Global Viewer'}));
  expect(await screen.findAllByText('Added the Kim user to the global viewer group')).not.toHaveLength(0);
  expect(await screen.findByRole('cell', {name: 'Kim'})).toBeInTheDocument();
  expect(bodies).toEqual([{email: 'kim@example.com', isGlobalViewer: true}]);
});

it('removes a global viewer', async () => {
  openAdminPage('/settings/globalviewers');
  await userEvent.click(await screen.findByRole('button', {name: 'Remove Global Viewer'}));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Remove Alex from Global Viewers Group?');
  await userEvent.click(within(dialog).getByRole('button', {name: 'Remove'}));
  expect(await screen.findByText('No global viewers available.')).toBeInTheDocument();
  await waitFor(() => expect(bodies).toEqual([{email: 'alex@example.com', isGlobalViewer: false}]));
});
