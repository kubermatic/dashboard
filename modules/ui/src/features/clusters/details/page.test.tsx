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
import userEvent, {type UserEvent} from '@testing-library/user-event';
import {http, HttpResponse, type JsonBodyType} from 'msw';
import {beforeEach, expect, it, vi} from 'vitest';
import {choose, fill} from '@/test/forms';
import {openPage, renderPart} from '@/test/render';
import type {Cluster} from '@/api/generated';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {API, clusterAnswers} from '../test-cluster';
import {groupEvents} from '@/components/event-list';
import {versionChoices} from './summary';
import {ClusterVersionDialog, CniVersionDialog} from './version-dialogs';

const PAGE = '/projects/p1/clusters/c1';
const CLUSTER = {
  id: 'c1',
  name: 'web',
  annotations: {presetName: 'cheap', secret: 'x'},
  spec: {
    version: '1.30.2',
    cloud: {dc: 'fra', hetzner: {}},
    cniPlugin: {type: 'cilium', version: '1.14.3'},
    enableUserSSHKeyAgent: true,
  },
  status: {externalCCMMigration: 'Supported'},
};

function mockCluster(
  change: {spec?: object; [key: string]: unknown} = {},
  answers: Record<string, JsonBodyType> = {},
): void {
  const cluster = {...CLUSTER, ...change, spec: {...CLUSTER.spec, ...change.spec}};
  clusterAnswers({
    '': cluster as JsonBodyType,
    '/sshkeys': [{id: 'k1', name: 'laptop'}],
    '/events': [],
    '/upgrades': [
      {version: '1.30.2'},
      {version: '1.30.9'},
      {version: '1.31.1'},
      {version: '1.32.0', restrictedByKubeletVersion: true},
    ],
    '/cniversions': {versions: ['1.13.0', '1.15.3', '1.14.9']},
    '/nodes': [{id: 'n1'}],
    '/metrics': {nodes: {cpuTotalMillicores: 100, cpuAvailableMillicores: 2000}},
    '/machinedeployments': [{id: 'm', status: {replicas: 1, availableReplicas: 1}}],
    '/addons': [],
    '/applicationinstallations': [],
    ...answers,
  });
}

/** Opens an entry of the menu and returns its dialog. */
async function openDialog(user: UserEvent, entry: string): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', {name: 'More actions'}));
  const item = await screen.findByRole('menuitem', {name: entry});
  await waitFor(() => expect(item).not.toHaveAttribute('data-disabled'));
  await user.click(item);
  return screen.findByRole('dialog');
}

beforeEach(() => {
  answer({
    '/api/v1/dc': [{metadata: {name: 'fra'}, spec: {country: 'DE', location: 'Frankfurt', seed: 's'}}],
    '/api/v2/seeds/s/settings': {},
    '/api/v2/projects/p1/presets': {name: 'cheap', enabled: true, providers: [{name: 'hetzner', enabled: true}]},
  });
  mockCluster();
});

it('shows the properties of a cluster', async () => {
  openPage(PAGE, {settings: {annotations: {hiddenAnnotations: ['secret']}}});
  expect(await screen.findByRole('heading', {name: 'web', level: 1})).toBeInTheDocument();
  const main = screen.getByRole('main');
  await waitFor(() => expect(main).toHaveTextContent('Updates available'));
  await waitFor(() => expect(main).toHaveTextContent('PresetcheapActive'));
  expect(main).toHaveTextContent('RegionDE (Frankfurt)');
  expect(main).toHaveTextContent('SSH Keyslaptop');
  expect(main).toHaveTextContent('Some Kubernetes versions are not available');
  expect(await screen.findByText('100 of 2000 millicores')).toBeInTheDocument();
  expect(await screen.findByRole('button', {name: 'Change CNI Version'})).toBeInTheDocument();
  expect(main).not.toHaveTextContent('secret');
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Events', 'RBAC', 'Addons', 'Applications']);
});

it('shows more tabs for the features of the cluster', async () => {
  answer({'/api/v2/seeds/s/settings': {mla: {user_cluster_mla_enabled: true}}});
  mockCluster({spec: {opaIntegration: {enabled: true}, kyverno: {enabled: true}, mla: {loggingEnabled: true}}});
  openPage(PAGE);
  await screen.findByRole('tab', {name: 'Monitoring, Logging & Alerting'});
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual([
    'Events',
    'RBAC',
    'Addons',
    'Applications',
    'OPA Constraints',
    'OPA Gatekeeper Config',
    'Kyverno Policies',
    'Monitoring, Logging & Alerting',
  ]);
});

it('does not let viewers change anything', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  openPage(PAGE);
  await userEvent.click(await screen.findByRole('button', {name: 'More actions'}));
  for (const name of ['Edit Cluster', 'Edit Provider', 'Manage SSH keys', 'Revoke Token', 'Delete Cluster']) {
    expect(await screen.findByRole('menuitem', {name})).toHaveAttribute('data-disabled');
  }
  expect(screen.queryByRole('button', {name: 'Change Version'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Start Migration'})).not.toBeInTheDocument();
});

// Without the page around them, because they are slow to test there.
const DIALOG = {projectId: 'p1', cluster: CLUSTER as unknown as Cluster, onClose: () => undefined};

it('changes the versions of the cluster and its machines', async () => {
  const user = userEvent.setup();
  const patches = record('patch', API);
  const upgrades = record('put', `${API}/nodes/upgrades`);
  renderPart(<ClusterVersionDialog {...DIALOG} versions={['1.31.1', '1.30.9']} />);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('combobox')).toHaveTextContent('1.31.1');
  await choose(user, dialog, /Control Plane Version/, '1.30.9');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Upgrade Machine Deployments'}));
  await user.click(within(dialog).getByRole('button', {name: 'Change Version'}));
  await waitFor(() => expect(upgrades).toMatchObject([{body: {version: '1.30.9'}}]));
  expect(patches).toMatchObject([{body: {spec: {version: '1.30.9'}}}]);
});

it('changes the version of the CNI', async () => {
  const patches = record('patch', API);
  renderPart(<CniVersionDialog {...DIALOG} versions={['1.14.9', '1.15.3']} />);
  await userEvent.click(await screen.findByRole('button', {name: 'Change CNI Version'}));
  await waitFor(() => expect(patches).toMatchObject([{body: {spec: {cniPlugin: {version: '1.14.9'}}}}]));
});

it('starts the migration to the external CCM', async () => {
  const user = userEvent.setup();
  const sent = record('post', `${API}/externalccmmigration`);
  openPage(PAGE);
  await user.click(await screen.findByText('Additional Cluster Information'));
  await user.click(await screen.findByRole('button', {name: 'Start Migration', hidden: true}));
  await user.click(await screen.findByRole('button', {name: 'Start'}));
  await screen.findByText('Started external CCM migration procedure of web cluster');
  expect(sent).toMatchObject([{body: {}}]);
});

it('replaces the provider settings', async () => {
  const user = userEvent.setup();
  const patches = record('patch', API);
  openPage(PAGE);
  const dialog = await openDialog(user, 'Edit Provider');
  const save = within(dialog).getByRole('button', {name: 'Save Changes'});
  await user.click(save);
  expect(dialog).toHaveTextContent('Required');
  const token = 'a'.repeat(64);
  await user.click(within(dialog).getByLabelText(/API Token/));
  await user.paste(token);
  await user.click(save);
  await screen.findByText('Updated the web cluster');
  expect(patches).toMatchObject([{body: {spec: {cloud: {hetzner: {token}}}}}]);
});

it('manages the SSH keys', async () => {
  const user = userEvent.setup();
  answer({
    '/api/v1/projects/p1/sshkeys': [
      {id: 'k1', name: 'laptop'},
      {id: 'k2', name: 'office'},
    ],
  });
  const added = record('put', `${API}/sshkeys/k2`);
  const removed = record('delete', `${API}/sshkeys/k1`);
  openPage(PAGE);
  const dialog = await openDialog(user, 'Manage SSH keys');
  await choose(user, dialog, /Add existing SSH key/, 'office');
  await screen.findByText('Added the office SSH key to the web cluster');
  expect(added).toHaveLength(1);
  await user.click(await within(dialog).findByRole('button', {name: 'Remove SSH key laptop'}));
  await user.click(await screen.findByRole('button', {name: 'Remove'}));
  await screen.findByText('Removed the laptop SSH key from the web cluster');
  expect(removed).toHaveLength(1);
});

it('revokes the tokens', async () => {
  const user = userEvent.setup();
  const admin = record('put', `${API}/token`);
  const viewer = record('put', `${API}/viewertoken`);
  openPage(PAGE);
  const dialog = await openDialog(user, 'Revoke Token');
  const revoke = within(dialog).getByRole('button', {name: 'Revoke Token'});
  expect(revoke).toBeDisabled();
  await user.click(within(dialog).getByRole('checkbox', {name: 'Revoke Viewer Token'}));
  await user.click(revoke);
  await screen.findByText('Revoked the viewer token from the web cluster');
  expect(viewer).toMatchObject([{body: {token: ''}}]);
  expect(admin).toEqual([]);
});

it('downloads and shares the kubeconfig', async () => {
  const user = userEvent.setup();
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  openPage(PAGE, {settings: {enableOIDCKubeconfig: true, enableShareCluster: true}});
  await user.click(await screen.findByRole('button', {name: 'Get Kubeconfig'}));
  let dialog = await screen.findByRole('dialog', {name: 'Download Kubeconfig'});
  await user.click(within(dialog).getByRole('radio', {name: /oidc-login plugin/}));
  await user.click(within(dialog).getByRole('button', {name: 'Get Kubeconfig'}));
  const url = new URL(open.mock.calls[0]![0] as string);
  expect(url.pathname).toBe('/api/v1/kubeconfig');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    project_id: 'p1',
    cluster_id: 'c1',
    user_id: ME.id,
    oidc_kubelogin_enabled: 'true',
    origin: window.location.origin,
  });
  open.mockRestore();

  dialog = await openDialog(user, 'Share Cluster');
  expect(dialog).toHaveTextContent('oidc_kubelogin_enabled=false');
});

it('adds machine networks to the existing ones', async () => {
  const user = userEvent.setup();
  const old = {cidr: '10.0.0.0/24', dnsServers: ['8.8.8.8'], gateway: '10.0.0.1'};
  mockCluster({spec: {machineNetworks: [old]}});
  const patches = record('patch', API);
  openPage(PAGE);
  const add = await screen.findByRole('button', {name: 'Add Machine Network'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /CIDR Range/, '10.1.0.0/24');
  await fill(user, dialog, /DNS Servers/, '8.8.8.8, 8.8.4.4');
  await fill(user, dialog, /Gateway/, '10.1.0.1');
  await user.click(within(dialog).getByRole('button', {name: 'Add Machine Network'}));
  await screen.findByText('Added the machine network for the web cluster');
  const added = {cidr: '10.1.0.0/24', dnsServers: ['8.8.8.8', '8.8.4.4'], gateway: '10.1.0.1'};
  expect(patches).toMatchObject([{body: {spec: {machineNetworks: [old, added]}}}]);
});

it('goes to the list when the cluster is deleted', async () => {
  const user = userEvent.setup();
  server.use(http.delete(`*${API}`, () => HttpResponse.json({})));
  answer({'/api/v2/projects/p1/clusters': {clusters: []}});
  const router = openPage(PAGE);
  const dialog = await openDialog(user, 'Delete Cluster');
  await fill(user, dialog, /Cluster Name/, 'web');
  await user.click(within(dialog).getByRole('button', {name: 'Delete Cluster'}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters'));
});

it('groups equal events and keeps the last one', () => {
  const event = {type: 'Warning', message: 'No image', involvedObject: {name: 'pod'}};
  expect(
    groupEvents([
      {...event, count: 2, lastTimestamp: '1'},
      {...event, type: 'Normal'},
      {...event, count: 3, lastTimestamp: '2'},
    ]),
  ).toEqual([
    {...event, count: 5, lastTimestamp: '2'},
    {...event, type: 'Normal', count: 1},
  ]);
});

it('offers the newest version first', () => {
  const upgrades = ['1.29.9', '1.30.2', '1.31.0', '1.31.10'].map(version => ({version}));
  expect(versionChoices('1.30.2', upgrades)).toEqual({
    versions: ['1.31.10', '1.31.0', '1.29.9'],
    updatesAvailable: true,
    restricted: false,
  });
});

it('shows why the events cannot be loaded', async () => {
  mockCluster();
  server.use(http.get(`*${API}/events`, () => new HttpResponse(null, {status: 403}), {once: true}));
  const user = userEvent.setup();
  openPage(PAGE);
  const retry = await screen.findByRole('button', {name: 'Retry'});
  expect(screen.queryByText('No events available.')).not.toBeInTheDocument();
  await user.click(retry);
  expect(await screen.findByText('No events available.')).toBeInTheDocument();
});
