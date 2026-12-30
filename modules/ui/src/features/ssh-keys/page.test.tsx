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
import type {SshKey} from '@/api/generated';
import {ME, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';

const PUBLIC_KEY = `ssh-ed25519 ${btoa('ssh-ed25519 data')} kim@laptop`;
let keys: SshKey[];

beforeEach(() => {
  keys = [{id: 'k1', name: 'office', spec: {fingerprint: 'aa:bb', publicKey: 'ssh-rsa AAAA'}}];
  server.use(
    http.get('*/api/v1/projects/p1/sshkeys', () => HttpResponse.json(keys)),
    http.post('*/api/v1/projects/p1/sshkeys', async ({request}) => {
      const key = {id: 'k2', ...((await request.json()) as SshKey)};
      keys = [...keys, key];
      return HttpResponse.json(key, {status: 201});
    }),
    http.delete('*/api/v1/projects/p1/sshkeys/:id', ({params}) => {
      keys = keys.filter(key => key.id !== params.id);
      return HttpResponse.json({});
    }),
  );
});

it('adds a key and takes its name from the comment', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/sshkeys');
  await screen.findByText('aa:bb');
  await user.click(screen.getByRole('button', {name: 'Add SSH Key'}));
  const dialog = await screen.findByRole('dialog');

  await user.click(within(dialog).getByLabelText(/Public SSH Key/));
  await user.paste(PUBLIC_KEY);
  await user.tab();
  expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('kim@laptop');
  await user.click(within(dialog).getByRole('button', {name: 'Add SSH Key'}));

  expect(await screen.findByText('Added the kim@laptop SSH key')).toBeInTheDocument();
  await waitFor(() => expect(keys[1]).toEqual({id: 'k2', name: 'kim@laptop', spec: {publicKey: PUBLIC_KEY}}));
  expect(await screen.findByRole('cell', {name: 'kim@laptop'})).toBeInTheDocument();
});

it('does not send an invalid key', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/sshkeys');
  await user.click(await screen.findByRole('button', {name: 'Add SSH Key'}));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText(/^Name/), 'x');
  await user.type(within(dialog).getByLabelText(/Public SSH Key/), 'nonsense');
  await user.click(within(dialog).getByRole('button', {name: 'Add SSH Key'}));

  expect(await within(dialog).findByText(/SSH key is invalid/)).toBeInTheDocument();
  expect(keys).toHaveLength(1);
});

it('deletes a key after a confirmation', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/sshkeys');
  await user.click(await screen.findByRole('button', {name: 'Delete SSH key'}));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Delete office SSH key of Shop project permanently?');
  await user.click(within(dialog).getByRole('button', {name: 'Delete'}));

  expect(await screen.findByText('No SSH keys available.')).toBeInTheDocument();
});

it('keeps the dialog open and shows the error when the API refuses', async () => {
  server.use(
    http.delete('*/api/v1/projects/p1/sshkeys/:id', () =>
      HttpResponse.json({error: {code: 409, message: 'key is in use'}}, {status: 409}),
    ),
  );
  const user = userEvent.setup();
  openPage('/projects/p1/sshkeys');
  await user.click(await screen.findByRole('button', {name: 'Delete SSH key'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));

  expect(await screen.findAllByText('key is in use')).not.toHaveLength(0);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
});

it('disables changes for viewers', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage('/projects/p1/sshkeys');
  await screen.findByText('aa:bb');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Delete SSH key'})).toBeDisabled());
  expect(screen.getByRole('button', {name: 'Add SSH Key'})).toBeDisabled();
});

it('is not available when the feature is turned off', async () => {
  server.use(http.get('*/api/v2/featuregates', () => HttpResponse.json({disableUserSSHKey: true})));
  openPage('/projects/p1/sshkeys');
  expect(await screen.findByText('Page not found')).toBeInTheDocument();
});
