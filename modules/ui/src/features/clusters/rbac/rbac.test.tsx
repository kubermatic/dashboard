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
import {beforeEach, expect, it, vi} from 'vitest';
import {choose, fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {record} from '@/test/requests';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ClusterRbac} from './cluster-rbac';

beforeEach(() => {
  clusterAnswers({
    '/serviceaccount': [
      {id: 'ci', name: 'ci', namespace: 'default'},
      {id: 'ci', name: 'ci', namespace: 'build'},
    ],
    '/clusterbindings': [
      {
        roleRefName: 'view',
        subjects: [
          {kind: 'ServiceAccount', name: 'ci', namespace: 'build'},
          {kind: 'User', name: 'kim@example.com'},
        ],
      },
      {roleRefName: 'admin'},
    ],
    '/bindings': [{roleRefName: 'edit', namespace: 'shop', subjects: [{kind: 'Group', name: 'oidc:devs'}]}],
    '/clusterrolenames': [{name: 'view'}, {name: 'admin'}],
    '/rolenames': [{name: 'edit', namespace: ['default', 'shop']}],
    '/namespaces': [{name: 'default'}, {name: 'build'}],
  });
});

const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', {name});

async function submitBinding(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(within(screen.getByRole('dialog', {name: /Binding/})).getByRole('button', {name: 'Add Binding'}));
}

it('manages service accounts and their bindings', async () => {
  const accounts = record('post', `${API}/serviceaccount`);
  const bound = record('post', `${API}/clusterroles/admin/clusterbindings`);
  const unbound = record('delete', `${API}/clusterroles/view/clusterbindings`);
  const deleted = record('delete', `${API}/serviceaccount/default/ci`);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  renderPart(<ClusterRbac projectId="p1" cluster={CLUSTER} />);
  // Accounts with the same name in different namespaces do not share their bindings.
  expect(await screen.findByRole('row', {name: /ci default No bindings available/})).toBeInTheDocument();
  expect(screen.getByRole('row', {name: /ci build view\s*Cluster/})).toBeInTheDocument();

  await user.click(button('Add Service Account'));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Name\b/, 'deploy');
  await choose(user, dialog, /^Namespace/, 'build');
  await user.click(within(dialog).getByRole('button', {name: 'Add Service Account'}));
  expect(await screen.findByText('Added the deploy service account')).toBeInTheDocument();
  expect(accounts[0]?.body).toEqual({name: 'deploy', namespace: 'build'});

  const row = within(screen.getByRole('row', {name: /ci default/}));
  await user.click(row.getByRole('button', {name: 'Download Kubeconfig'}));
  expect(open).toHaveBeenCalledWith(`${API}/serviceaccount/default/ci/kubeconfig`, '_blank', 'noopener,noreferrer');
  await user.click(row.getByRole('button', {name: 'Add Binding'}));
  await choose(user, await screen.findByRole('dialog', {name: /Binding/}), /^Role/, 'admin');
  await submitBinding(user);
  expect(await screen.findByText('Added binding to admin')).toBeInTheDocument();
  expect(bound[0]?.body).toEqual({serviceAccount: 'ci', serviceAccountNamespace: 'default'});

  await user.click(button('Delete binding to view'));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Removed ci ServiceAccount from the binding')).toBeInTheDocument();
  expect(unbound[0]?.body).toEqual({serviceAccount: 'ci', serviceAccountNamespace: 'build'});

  await user.click(row.getByRole('button', {name: 'Delete Service Account'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Removed service account ci from web')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});

it('gives a user access to the cluster', async () => {
  const sent = record('post', `${API}/clusterroles/view/clusterbindings`);
  const user = userEvent.setup();
  renderPart(<ClusterRbac projectId="p1" cluster={CLUSTER} />);
  await user.click(await screen.findByRole('button', {name: 'Users'}));
  expect(await screen.findByRole('row', {name: /kim@example.com Cluster view/})).toBeInTheDocument();
  await user.click(button('Add Binding'));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^User Email/, 'a;b');
  expect(await within(dialog).findByText(/User Email cannot contain special characters/)).toBeInTheDocument();
  await fill(user, dialog, /^User Email/, 'max@example.com');
  await choose(user, dialog, /^Role/, 'view');
  await submitBinding(user);
  expect(await screen.findByText('Added the max@example.com cluster binding')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({userEmail: 'max@example.com'});
});

it('gives a group access to a namespace, and removes it', async () => {
  const sent = record('post', `${API}/roles/shop/edit/bindings`);
  const removed = record('delete', `${API}/roles/shop/edit/bindings`);
  const user = userEvent.setup();
  renderPart(<ClusterRbac projectId="p1" cluster={CLUSTER} />);
  await user.click(await screen.findByRole('button', {name: 'Groups'}));
  expect(await screen.findByRole('row', {name: /oidc:devs Namespace edit shop/})).toBeInTheDocument();
  await user.click(button('Add Binding'));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Group/, 'ops');
  await user.click(within(dialog).getByRole('checkbox', {name: 'OIDC group'}));
  await choose(user, dialog, /^Scope/, 'Namespace');
  await choose(user, dialog, /^Role/, 'edit');
  await submitBinding(user);
  expect(await within(dialog).findByText('Required')).toBeInTheDocument();
  await choose(user, dialog, /^Namespace/, 'shop');
  await submitBinding(user);
  expect(await screen.findByText('Added the ops binding')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({group: 'ops', oidcGroup: false});

  await user.click(button('Delete Binding'));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  await waitFor(() => expect(removed[0]?.body).toEqual({group: 'oidc:devs'}));
});
