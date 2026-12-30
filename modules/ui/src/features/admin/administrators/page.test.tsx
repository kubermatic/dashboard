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
import type {Admin} from '@/api/generated';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

let admins: Admin[];
let bodies: Admin[];

beforeEach(() => {
  bodies = [];
  admins = [
    {name: 'Kim', email: 'kim@example.com', isAdmin: true},
    {name: 'Alex', email: 'alex@example.com', isAdmin: true},
    {name: 'Robin', email: 'robin@example.com', isAdmin: true, grantedByGroup: 'ops'},
  ];
  server.use(
    http.get('*/api/v1/admin', () => HttpResponse.json(admins)),
    http.put('*/api/v1/admin', async ({request}) => {
      const body = (await request.json()) as Admin;
      bodies.push(body);
      admins = admins.filter(({email}) => email !== body.email);
      if (body.isAdmin) {
        admins.push({...body, name: 'Sam'});
      }
      return HttpResponse.json({name: 'Sam', ...body});
    }),
  );
});

const removeButton = async (name: RegExp): Promise<HTMLElement> =>
  within(await screen.findByRole('row', {name})).getByRole('button', {name: 'Remove Administrator'});

it('adds an administrator', async () => {
  openAdminPage('/settings/administrators');
  await userEvent.click(await screen.findByRole('button', {name: 'Add Administrator'}));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', {name: 'Add Administrator'}));
  expect(await dialog.findByText('Required')).toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText(/Email/), 'sam');
  expect(await dialog.findByText('Invalid email')).toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText(/Email/), '@localhost');
  await userEvent.click(dialog.getByRole('button', {name: 'Add Administrator'}));

  expect(await screen.findAllByText('Added the Sam user to the admin group')).not.toHaveLength(0);
  expect(bodies).toEqual([{email: 'sam@localhost', isAdmin: true}]);
  expect(await screen.findByRole('row', {name: /Sam/})).toBeInTheDocument();
});

it('removes an administrator', async () => {
  openAdminPage('/settings/administrators');
  const button = await removeButton(/Alex/);
  expect(button).toHaveAttribute('id', `km-admin-delete-${btoa('alex@example.com')}`);
  await userEvent.click(button);
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Remove Alex from administrators?');
  await userEvent.click(within(dialog).getByRole('button', {name: 'Remove'}));
  await waitFor(() => expect(screen.queryByRole('row', {name: /Alex/})).not.toBeInTheDocument());
  expect(bodies).toEqual([{name: 'Alex', email: 'alex@example.com', isAdmin: false}]);
});

it('protects the current user and admins from a group', async () => {
  openAdminPage('/settings/administrators');
  expect(await removeButton(/Kim/)).toBeDisabled();
  expect(await removeButton(/Robin/)).toBeDisabled();
  expect(screen.getByText('via ops')).toHaveAttribute('title', expect.stringContaining("OIDC group 'ops'"));
  expect(await removeButton(/Alex/)).toBeEnabled();
});
