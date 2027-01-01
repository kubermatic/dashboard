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
import type {PublicServiceAccountToken} from '@/api/generated';
import {server} from '@/test/server';
import {openPage} from '@/test/render';

const URL = '*/api/v1/projects/p1/serviceaccounts';
let sent: JsonBodyType;
let tokens: PublicServiceAccountToken[];

beforeEach(() => {
  sent = undefined;
  tokens = [];
  const record = async ({request}: {request: Request}): Promise<Response> => {
    sent = (await request.json()) as JsonBodyType;
    return HttpResponse.json(sent);
  };
  server.use(
    http.get(URL, () => HttpResponse.json([{id: 's1', name: 'ci', group: 'editors-p1', status: 'Active'}])),
    http.post(URL, record),
    http.put(`${URL}/s1`, record),
    http.get(`${URL}/s1/tokens`, () => HttpResponse.json(tokens)),
    http.patch(`${URL}/s1/tokens/t1`, record),
    http.post(`${URL}/s1/tokens`, async ({request}) => {
      const token = {id: 't1', ...((await request.json()) as {name: string})};
      tokens = [token];
      return HttpResponse.json({...token, token: 'top-secret'}, {status: 201});
    }),
  );
});

it('creates a service account as editor by default', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/serviceaccounts');
  const create = await screen.findByRole('button', {name: 'Create Service Account'});
  await waitFor(() => expect(create).toBeEnabled());
  await user.click(create);
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText(/Name/), 'deploy');
  await user.click(within(dialog).getByRole('button', {name: 'Create Service Account'}));
  await waitFor(() => expect(sent).toEqual({name: 'deploy', group: 'editors'}));
});

it('sends the group without the project suffix when editing', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/serviceaccounts');
  const edit = await screen.findByRole('button', {name: 'Edit service account'});
  await waitFor(() => expect(edit).toBeEnabled());
  await user.click(edit);
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toEqual({id: 's1', name: 'ci', group: 'editors', status: 'Active'}));
});

it('shows the secret of a new token until it is confirmed', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/serviceaccounts');
  await user.click(await screen.findByRole('cell', {name: 'ci'}));
  await user.click(await screen.findByRole('button', {name: 'Add Token'}));
  await user.type(await screen.findByLabelText(/Name/), 'build');
  await user.click(within(screen.getByRole('dialog', {name: 'Add Token'})).getByRole('button', {name: 'Add Token'}));

  expect(await screen.findByText('top-secret')).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.getByText('top-secret')).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Got It'}));
  await waitFor(() => expect(screen.queryByText('top-secret')).not.toBeInTheDocument());
  expect(await screen.findByRole('cell', {name: 'build'})).toBeInTheDocument();
});

it('renames a token with a merge patch', async () => {
  tokens = [{id: 't1', name: 'old'}];
  const user = userEvent.setup();
  openPage('/projects/p1/serviceaccounts');
  await user.click(await screen.findByRole('cell', {name: 'ci'}));
  await user.click(await screen.findByRole('button', {name: 'Edit token'}));
  const name = await screen.findByLabelText(/Name/);
  await user.clear(name);
  await user.type(name, 'new');
  await user.click(screen.getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toEqual({name: 'new'}));
});
