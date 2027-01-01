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
import {encodeBase64} from '@/lib/base64';
import {choose, fill} from '@/test/forms';
import {answer, record} from '@/test/requests';
import {server} from '@/test/server';
import {openAdminPage} from '../test-helpers';

const PATH = '/api/v2/seeds/europe/rulegroups';

beforeEach(() => {
  answer({
    '/api/v1/seed': ['europe', 'asia'],
    [PATH]: [{name: 'cpu', type: 'Metrics', data: encodeBase64('name: cpu\nrules: []\n')}],
  });
  server.use(http.get('*/api/v2/seeds/asia/rulegroups', () => new HttpResponse(null, {status: 404})));
});

it('adds a rule group, with the name from its YAML', async () => {
  const sent = record('post', PATH);
  const user = userEvent.setup();
  openAdminPage('/settings/rulegroups');
  expect(await screen.findByRole('row', {name: /cpu Metrics europe/})).toBeInTheDocument();
  expect(screen.getByText('The rule groups of these seeds could not be loaded: asia')).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Add Rule Group'}));
  const dialog = await screen.findByRole('dialog');
  await choose(user, dialog, /^Seed/, 'europe');
  await choose(user, dialog, /^Type/, 'Logs');
  const submit = within(dialog).getByRole('button', {name: 'Add Rule Group'});
  await user.click(submit);
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  await fill(user, dialog, /^Data/, 'name: [');
  expect(await within(dialog).findByText(/Invalid YAML/)).toBeInTheDocument();
  await fill(user, dialog, /^Data/, 'rules: []');
  expect(await within(dialog).findByText('The rule group needs a name.')).toBeInTheDocument();
  await fill(user, dialog, /^Data/, 'name: größe');
  await user.click(submit);
  expect(await screen.findByText('The Rule Group größe was created')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({name: 'größe', type: 'Logs', data: encodeBase64('name: größe')});
});

it('edits a rule group', async () => {
  const sent = record('put', `${PATH}/cpu`);
  const user = userEvent.setup();
  openAdminPage('/settings/rulegroups');
  await user.click(await screen.findByRole('button', {name: 'Edit rule group'}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText(/^Data/)).toHaveValue('name: cpu\nrules: []\n');
  await fill(user, dialog, /^Data/, 'name: other');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({name: 'cpu', type: 'Metrics', data: encodeBase64('name: other')});
});

it('deletes a rule group', async () => {
  const sent = record('delete', `${PATH}/cpu`);
  const user = userEvent.setup();
  openAdminPage('/settings/rulegroups');
  await user.click(await screen.findByRole('button', {name: 'Delete rule group'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('The Rule Group cpu was deleted')).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});

it('shows an error when no seed answers', async () => {
  server.use(http.get(`*${PATH}`, () => new HttpResponse(null, {status: 403}), {once: true}));
  const user = userEvent.setup();
  openAdminPage('/settings/rulegroups');
  const retry = await screen.findByRole('button', {name: 'Retry'});
  expect(screen.queryByText('No rule groups available.')).not.toBeInTheDocument();
  await user.click(retry);
  expect(await screen.findByRole('row', {name: /cpu Metrics europe/})).toBeInTheDocument();
});
