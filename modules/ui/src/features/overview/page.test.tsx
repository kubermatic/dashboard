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
import {ME, PROJECT, server, signedInAs} from '@/test/server';
import {openPage} from '@/test/render';

const UP = 'HealthStatusUp';
const HEALTHY = Object.fromEntries(
  [
    'apiserver',
    'controller',
    'etcd',
    'scheduler',
    'machineController',
    'cloudProviderInfrastructure',
    'userClusterControllerManager',
  ].map(part => [part, UP]),
);
const get = (path: string, body: JsonBodyType): void =>
  server.use(http.get(`*/api/${path}`, () => HttpResponse.json(body)));
const row = async (name: string): Promise<HTMLElement> => (await screen.findByRole('link', {name})).closest('tr')!;

beforeEach(() => {
  get('v1/projects/p1', {...PROJECT, labels: {team: 'shop'}, owners: [ME]});
  get('v2/projects/p1/clusters', {
    clusters: [
      {id: 'c1', name: 'live', spec: {cloud: {aws: {}}}},
      {id: 'c2', name: 'new', spec: {cloud: {aws: {}}}},
    ],
  });
  get('v2/projects/p1/clusters/c1/health', HEALTHY);
  get('v2/projects/p1/clusters/c2/health', {...HEALTHY, apiserver: 'HealthStatusProvisioning'});
  get('v2/projects/p1/clusters/c1/machinedeployments', [
    {status: {replicas: 3, availableReplicas: 2, updatedReplicas: 3}},
    {status: {replicas: 1, availableReplicas: 1, updatedReplicas: 1}},
  ]);
  get('v2/projects/p1/kubernetes/clusters', [
    {id: 'e1', name: 'broken', cloud: {bringYourOwn: {}}, status: {state: 'Error', statusMessage: 'no route'}},
    {id: 'e2', name: 'one', cloud: {kubeOne: {providerName: 'gcp'}}, status: {state: 'Running'}},
  ]);
  get('v1/projects/p1/users', [ME, {id: 'u2', name: 'Lee', email: 'lee@example.com'}]);
});

it('shows the state and the machines of the clusters', async () => {
  openPage('/projects/p1/overview');
  const live = await row('live');
  await waitFor(() => expect(live).toHaveTextContent('Running'));
  await waitFor(() => expect(live).toHaveTextContent('3 / 4 (updating)'));
  // A cluster that is not ready is not asked for its machines. The test would fail on that request.
  expect(await row('new')).toHaveTextContent('Provisioning–');
  expect(within(live).getByRole('link')).toHaveAttribute('href', '/projects/p1/clusters/c1');
});

it('separates external and KubeOne clusters', async () => {
  openPage('/projects/p1/overview');
  expect(await screen.findByRole('link', {name: '1 External Clusters'})).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', {name: 'External Clusters'}));
  expect(
    within((await screen.findByRole('cell', {name: 'broken'})).closest('tr')!).getByRole('img', {name: 'Custom'}),
  ).toBeInTheDocument();
  expect(screen.queryByRole('link', {name: 'broken'})).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', {name: 'KubeOne Clusters'}));
  expect(await row('one')).toHaveTextContent('Running');
  expect(within(await row('one')).getByRole('img', {name: 'Google Cloud'})).toBeInTheDocument();
});

it('shows labels, members and the distribution of the clusters', async () => {
  openPage('/projects/p1/overview');
  expect(await screen.findByText('team: shop')).toBeInTheDocument();
  expect(await screen.findByText('Lee')).toBeInTheDocument();
  expect(await screen.findByRole('meter', {name: 'AWS'})).toHaveAttribute('aria-valuetext', '2 of 4');
});

it('hides members and service accounts from viewers', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage('/projects/p1/overview');
  await row('live');
  expect(screen.getByRole('button', {name: 'Edit Project'})).toBeDisabled();
  expect(screen.queryByText('Lee')).not.toBeInTheDocument();
  const resources = within(screen.getByRole('list', {name: 'Resources'}));
  expect(resources.queryByRole('link', {name: /Service Accounts/})).not.toBeInTheDocument();
});

it('creates resources from one menu', async () => {
  const user = userEvent.setup();
  get('v1/dc', []);
  const router = openPage('/projects/p1/overview', {settings: {enableEtcdBackup: true}});
  const open = async (): Promise<string[]> => {
    await user.click(await screen.findByRole('button', {name: 'Create Resource'}));
    return (await screen.findAllByRole('menuitem')).map(({textContent}) => textContent);
  };
  expect(await open()).toEqual([
    'Cluster',
    'Cluster from Template',
    'External Cluster',
    'Cluster Template',
    'Automatic Backup',
    'Snapshot',
  ]);
  // There is no template.
  expect(screen.getByRole('menuitem', {name: 'Cluster from Template'})).toHaveAttribute('data-disabled');
  await user.click(screen.getByRole('menuitem', {name: 'Snapshot'}));
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', {name: 'Cancel'}));
  await open();
  await user.click(screen.getByRole('menuitem', {name: 'Cluster Template'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/wizard'));
  expect(router.state.location.state).toEqual({mode: 'create-cluster-template'});
});
