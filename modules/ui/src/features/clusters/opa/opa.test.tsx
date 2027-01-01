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
import {expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {server} from '@/test/server';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ClusterConstraints} from './cluster-constraints';
import {GatekeeperConfig} from './gatekeeper-config';

const CONSTRAINTS = `${API}/constraints`;
const CONFIG = `${API}/gatekeeper/config`;

it('manages constraints and shows their violations', async () => {
  answer({
    '/api/v2/constrainttemplates': [{name: 'labels', spec: {crd: {spec: {names: {kind: 'RequiredLabels'}}}}}],
  });
  clusterAnswers({
    '/constraints': [
      {
        name: 'owner',
        spec: {constraintType: 'RequiredLabels', match: {kinds: [{kinds: ['Pod', 'Service']}]}, parameters: {a: 1}},
        status: {violations: [{name: 'shop', namespace: 'default', kind: 'Pod', message: 'no owner'}]},
      },
      {name: 'global', labels: {default: 'true'}, spec: {constraintType: 'RequiredLabels', disabled: true}},
    ],
  });
  const created = record('post', CONSTRAINTS);
  const patched = record('patch', `${CONSTRAINTS}/owner`);
  const deleted = record('delete', `${CONSTRAINTS}/owner`);
  const user = userEvent.setup();
  renderPart(<ClusterConstraints projectId="p1" cluster={CLUSTER} />);

  const row = within(await screen.findByRole('row', {name: /owner RequiredLabels Pod, Service/}));
  const byAdmin = within(screen.getByRole('row', {name: /global Admin Constraint.*disabled by your admin/}));
  expect(byAdmin.getByRole('button', {name: 'Edit Constraint'})).toBeDisabled();
  expect(byAdmin.getByRole('button', {name: 'Delete Constraint'})).toBeDisabled();

  await user.click(row.getByRole('button', {name: 'Show 1 violations of owner'}));
  expect(await screen.findByRole('row', {name: /shop default Pod no owner/})).toBeInTheDocument();
  await user.keyboard('{Escape}');

  await user.click(await screen.findByRole('button', {name: 'Add Constraint'}));
  const adding = await screen.findByRole('dialog', {name: 'Add Constraint'});
  await fill(user, adding, /^Constraint Name/, 'team');
  await choose(user, adding, /^Constraint Template/, 'labels');
  await fill(user, adding, 'Spec', 'match: {scope: "*"}');
  await user.click(within(adding).getByRole('button', {name: 'Add Constraint'}));
  expect(await screen.findByText('Created the team constraint')).toBeInTheDocument();
  expect(created[0]?.body).toEqual({name: 'team', spec: {match: {scope: '*'}, constraintType: 'RequiredLabels'}});

  await user.click(row.getByRole('button', {name: 'Edit Constraint'}));
  const editing = await screen.findByRole('dialog', {name: 'Edit Constraint'});
  await fill(user, editing, 'Spec', 'enforcementAction: warn');
  await user.click(within(editing).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the owner constraint')).toBeInTheDocument();
  // The API merges the change, so what was removed has to be null.
  expect(patched[0]?.body).toEqual({
    name: 'owner',
    spec: {constraintType: 'RequiredLabels', enforcementAction: 'warn', match: null, parameters: null},
  });

  await user.click(row.getByRole('button', {name: 'Delete Constraint'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the owner constraint')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});

it('adds a gatekeeper config', async () => {
  clusterAnswers({});
  server.use(http.get(`*${CONFIG}`, () => new HttpResponse(null, {status: 404})));
  const sent = record('post', CONFIG);
  const user = userEvent.setup();
  renderPart(<GatekeeperConfig projectId="p1" cluster={CLUSTER} />);
  const add = await screen.findByRole('button', {name: 'Add Gatekeeper Config'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Spec/, 'readiness: {statsEnabled: true}');
  await user.click(within(dialog).getByRole('button', {name: 'Add Gatekeeper Config'}));
  expect(await screen.findByText('Created the Gatekeeper config')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({spec: {readiness: {statsEnabled: true}}});
});

it('changes and deletes a gatekeeper config', async () => {
  const match = [{excludedNamespaces: ['kube-system'], processes: ['*']}];
  clusterAnswers({'/gatekeeper/config': {spec: {match, readiness: {statsEnabled: true}}}});
  const patched = record('patch', CONFIG);
  const deleted = record('delete', CONFIG);
  const user = userEvent.setup();
  renderPart(<GatekeeperConfig projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByText(/excludedNamespaces/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Edit Gatekeeper Config'}));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Spec/, 'readiness: {statsEnabled: false}');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the Gatekeeper config')).toBeInTheDocument();
  expect(patched[0]?.body).toEqual({spec: {readiness: {statsEnabled: false}, match: null}});
  await user.click(screen.getByRole('button', {name: 'Delete Gatekeeper Config'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the Gatekeeper config')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});
