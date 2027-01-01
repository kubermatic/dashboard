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
import {http, HttpResponse, type JsonBodyType} from 'msw';
import {beforeEach, expect, it} from 'vitest';
import {ME, server} from '@/test/server';
import {openPage} from '@/test/render';

const LEE = {id: 'u2', name: 'Lee', email: 'lee@example.com', projects: [{id: 'p1', group: 'viewers'}]};
const URL = '*/api/v1/projects/p1/users';
let sent: JsonBodyType;

beforeEach(() => {
  sent = undefined;
  server.use(
    http.get(URL, () => HttpResponse.json([ME, LEE])),
    http.post(URL, async ({request}) => {
      sent = (await request.json()) as JsonBodyType;
      return HttpResponse.json(sent, {status: 201});
    }),
    http.put(`${URL}/u2`, async ({request}) => {
      sent = (await request.json()) as JsonBodyType;
      return HttpResponse.json(sent);
    }),
  );
});

it('does not let users change themselves', async () => {
  openPage('/projects/p1/members');
  const me = (await screen.findByRole('cell', {name: 'kim@example.com'})).closest('tr')!;
  const lee = screen.getByRole('cell', {name: 'lee@example.com'}).closest('tr')!;
  await waitFor(() => expect(within(lee).getByRole('button', {name: 'Edit member'})).toBeEnabled());
  expect(within(me).getByRole('button', {name: 'Edit member'})).toBeDisabled();
  expect(within(me).getByRole('button', {name: 'Remove member'})).toBeDisabled();
});

it('requires a valid email and a role', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/members');
  const add = await screen.findByRole('button', {name: 'Add Member'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Add Member'});

  await user.type(within(dialog).getByLabelText(/Email/), 'sam');
  await user.click(submit);
  expect(await within(dialog).findByText('Invalid email')).toBeInTheDocument();
  expect(within(dialog).getByText('Required')).toBeInTheDocument();
  expect(sent).toBeUndefined();

  await user.type(within(dialog).getByLabelText(/Email/), '@example.com');
  await user.click(within(dialog).getByRole('radio', {name: /Editor/}));
  await user.click(submit);
  await waitFor(() => expect(sent).toEqual({email: 'sam@example.com', projects: [{id: 'p1', group: 'editors'}]}));
});

it('changes the role of a member', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/members');
  const row = (await screen.findByRole('cell', {name: 'lee@example.com'})).closest('tr')!;
  await waitFor(() => expect(within(row).getByRole('button', {name: 'Edit member'})).toBeEnabled());
  await user.click(within(row).getByRole('button', {name: 'Edit member'}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('radio', {name: /Viewer/})).toBeChecked();
  await user.click(within(dialog).getByRole('radio', {name: /Owner/}));
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() =>
    expect(sent).toEqual({id: 'u2', name: 'Lee', email: 'lee@example.com', projects: [{id: 'p1', group: 'owners'}]}),
  );
});
