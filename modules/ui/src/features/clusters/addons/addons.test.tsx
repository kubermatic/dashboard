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
import {fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ClusterAddons} from './cluster-addons';

const ADDONS = `${API}/addons`;

beforeEach(() => {
  answer({
    '/api/v1/addons': ['multus', 'kubeflow'],
    '/api/v1/addonconfigs': [
      {
        name: 'kubeflow',
        spec: {
          shortDescription: 'Machine learning',
          description: 'Runs <b>Kubeflow</b>',
          formSpec: [
            {displayName: 'Domain', internalName: 'domain.name', required: true, type: 'text', helpText: 'A DNS name'},
            {displayName: 'Replicas', internalName: 'Replicas', type: 'number'},
            {displayName: 'Notes', internalName: 'Notes', type: 'text-area'},
            {displayName: 'Use GPU', internalName: 'gpu', type: 'boolean'},
          ],
        },
      },
    ],
  });
});

it('installs an addon with the form from its configuration', async () => {
  clusterAnswers({'/addons': [{id: 'multus', name: 'multus', spec: {isDefault: true}}]});
  const sent = record('post', ADDONS);
  const user = userEvent.setup();
  renderPart(<ClusterAddons projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByRole('row', {name: /multus Default/})).toBeInTheDocument();
  const install = screen.getByRole('button', {name: 'Install Addon'});
  await waitFor(() => expect(install).toBeEnabled());
  await user.click(install);
  const catalog = within(await screen.findByRole('dialog'));
  expect(catalog.queryByRole('button', {name: 'multus'})).not.toBeInTheDocument();
  await user.click(catalog.getByRole('button', {name: 'kubeflow'}));
  expect(await screen.findByText('Runs Kubeflow')).toBeInTheDocument();
  const dialog = screen.getByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Install Addon'});
  await user.click(submit);
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  await fill(user, dialog, /^Domain/, 'ml.example.com');
  await fill(user, dialog, /^Replicas/, '3');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Use GPU'}));
  await user.click(submit);
  expect(await screen.findByText('Added the kubeflow addon to the web cluster')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    name: 'kubeflow',
    spec: {variables: {'domain.name': 'ml.example.com', Replicas: 3, gpu: true}, continuouslyReconcile: false},
  });
});

it('edits an addon and keeps variables without a field', async () => {
  const variables = {'domain.name': 'old.example.com', other: {a: 1}};
  clusterAnswers({'/addons': [{id: 'kubeflow', name: 'kubeflow', spec: {variables}}]});
  const sent = record('patch', `${ADDONS}/kubeflow`);
  const user = userEvent.setup();
  renderPart(<ClusterAddons projectId="p1" cluster={CLUSTER} />);
  const edit = await screen.findByRole('button', {name: 'Edit Addon'});
  await waitFor(() => expect(edit).toBeEnabled());
  await user.click(edit);
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Domain/, 'new.example.com');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Continuously reconcile addon'}));
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the kubeflow addon')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    name: 'kubeflow',
    spec: {variables: {'domain.name': 'new.example.com', other: {a: 1}}, continuouslyReconcile: true},
  });
});

it('deletes an addon', async () => {
  clusterAnswers({'/addons': [{id: 'multus', name: 'multus', spec: {isDefault: true}}]});
  const sent = record('delete', `${ADDONS}/multus`);
  const user = userEvent.setup();
  renderPart(<ClusterAddons projectId="p1" cluster={CLUSTER} />);
  const button = await screen.findByRole('button', {name: 'Delete Addon'});
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  const dialog = within(await screen.findByRole('alertdialog'));
  expect(dialog.getByText(/automatically restored after deletion/)).toBeInTheDocument();
  await user.click(dialog.getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the multus addon from the web cluster')).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});

it('does not let viewers change addons', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  clusterAnswers({'/addons': [{id: 'multus', name: 'multus'}]});
  renderPart(<ClusterAddons projectId="p1" cluster={CLUSTER} />);
  expect(await screen.findByRole('button', {name: 'Edit Addon'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Delete Addon'})).toBeDisabled();
  expect(screen.getByRole('button', {name: 'Install Addon'})).toBeDisabled();
});
