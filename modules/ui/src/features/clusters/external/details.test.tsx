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
import {expect, it, vi} from 'vitest';
import type {ExternalCluster} from '@/api/generated';
import {choose, fill} from '@/test/forms';
import {openPage} from '@/test/render';
import {answer, record} from '@/test/requests';
import {ME, server, signedInAs} from '@/test/server';
import {deploymentPatch} from './machine-dialogs';
import {API, mockExternal} from './test-helpers';

const PAGE = '/projects/p1/clusters/externalclusters/x1';
const GKE: ExternalCluster = {
  name: 'shop',
  cloud: {gke: {zone: 'us-central1-c'}},
  spec: {version: '1.32.4-gke.12', gkeclusterSpec: {subnetwork: 'net-1'}},
  status: {state: 'Running'},
};
const POOL = {
  id: 'pool-1',
  name: 'pool-1',
  phase: {state: 'Error', statusMessage: 'quota exceeded'},
  spec: {replicas: 2, template: {cloud: {}, operatingSystem: {}, versions: {kubelet: '1.32.4'}}},
  status: {readyReplicas: 1},
};

it('shows a cluster and changes its version', async () => {
  mockExternal(GKE, {
    '/upgrades': [{version: '1.33.1'}, {version: '1.33.4'}, {version: '1.34.0', restrictedByKubeletVersion: true}],
    '/machinedeployments': [POOL],
    '/metrics': {nodes: {cpuTotalMillicores: 100, cpuAvailableMillicores: 2000}},
  });
  const sent = record('patch', API);
  const openTab = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  openPage(PAGE);
  expect(await screen.findByRole('heading', {name: 'shop', level: 1})).toBeInTheDocument();
  const main = screen.getByRole('main');
  expect(main).toHaveTextContent('Sub Networknet-1');
  expect(await screen.findByText('100 / 2000 millicores')).toBeInTheDocument();
  const row = await screen.findByRole('row', {name: /pool-1/});
  expect(row).toHaveTextContent('quota exceeded');
  expect(row).toHaveTextContent('1 / 2');

  await user.click(screen.getByRole('button', {name: 'Get Kubeconfig'}));
  expect(openTab.mock.calls[0]![0]).toBe(`${API}/kubeconfig`);

  await user.click(await screen.findByRole('button', {name: 'Change Version'}));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('Some Kubernetes versions are not available');
  await user.click(within(dialog).getByRole('button', {name: 'Change Version'}));
  expect(await screen.findByText('Updating the shop cluster to the 1.33.4 version')).toBeInTheDocument();
  expect(sent).toEqual([{url: API, body: {spec: {version: '1.33.4'}}}]);
});

it('adds a node pool', async () => {
  mockExternal(GKE);
  answer({
    [`${API}/providers/gke/sizes`]: [{name: 'e2-medium', vcpus: 2, memory: 4096}],
    [`${API}/providers/gke/disktypes`]: [{name: 'pd-standard'}],
  });
  const sent = record('post', `${API}/machinedeployments`);
  const user = userEvent.setup();
  openPage(PAGE);
  const add = await screen.findByRole('button', {name: 'Add Machine Deployment'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', {name: 'Generate name'}));
  expect((within(dialog).getByLabelText(/^Name/) as HTMLInputElement).value).toMatch(/^[a-z]+-[a-z]+$/);
  await fill(user, dialog, /^Name/, 'pool-2');
  await waitFor(() =>
    expect(within(dialog).getByRole('combobox', {name: /^Machine Type/})).toHaveValue('e2-medium (2 vCPU, 4 GB RAM)'),
  );
  await waitFor(() => expect(within(dialog).getByRole('combobox', {name: /^Disk Type/})).toHaveValue('pd-standard'));
  await user.click(within(dialog).getByRole('button', {name: 'Add Node Pool'}));
  expect(await screen.findByText('Created the pool-2 machine deployment')).toBeInTheDocument();
  expect(sent[0]!.body).toEqual({
    name: 'pool-2',
    cloud: {gke: {config: {machineType: 'e2-medium', diskType: 'pd-standard', diskSizeGb: 100}}},
    spec: {replicas: 1, template: {versions: {kubelet: '1.32.4'}}},
  });
});

it('adds a node group of EKS', async () => {
  const vpcConfigRequest = {vpcId: 'vpc-1'};
  mockExternal({...GKE, cloud: {eks: {}}, spec: {version: 'v1.32.4-eks-1', eksclusterSpec: {vpcConfigRequest}}});
  answer({
    [`${API}/providers/eks/noderoles`]: [{roleName: 'node-role', arn: 'arn:node'}],
    [`${API}/providers/eks/instancetypes`]: [{name: 't3.medium', pretty_name: 'T3 Medium', vcpus: 2, memory: 4}],
    [`${API}/providers/eks/subnets`]: [{subnetId: 'subnet-1', availabilityZone: 'a'}],
  });
  const sent = record('post', `${API}/machinedeployments`);
  const user = userEvent.setup();
  openPage(PAGE);
  const add = await screen.findByRole('button', {name: 'Add Machine Deployment'});
  await waitFor(() => expect(add).toBeEnabled());
  await user.click(add);
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Name/, 'group-1');
  await choose(user, dialog, /^Node IAM Role/, 'node-role');
  expect(await within(dialog).findByText('T3 Medium (2 vCPU, 4 GB RAM)')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('combobox', {name: /^Subnets/}));
  await user.click(await screen.findByRole('option', {name: 'subnet-1 (a)'}));
  await user.click(within(dialog).getByRole('button', {name: 'Add Node Group', hidden: true}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.body).toEqual({
    name: 'group-1',
    cloud: {
      eks: {
        nodeRole: 'arn:node',
        architecture: 'x86_64',
        instanceTypes: ['t3.medium'],
        diskSize: 20,
        subnets: ['subnet-1'],
        scalingConfig: {desiredSize: 1, maxSize: 1, minSize: 1},
      },
    },
  });
});

it('replaces the kubeconfig of a connected cluster', async () => {
  const labels = {'is-imported': 'true'};
  mockExternal(
    {name: 'mine', labels, cloud: {bringYourOwn: {}}, status: {state: 'Running'}},
    {'/nodes': [{id: 'n1', name: 'node-1', status: {nodeInfo: {kubeletVersion: 'v1.32.1'}}}]},
  );
  const sent = record('put', API);
  const user = userEvent.setup();
  openPage(PAGE);
  expect(await screen.findByRole('row', {name: /node-1/})).toHaveTextContent('v1.32.1');
  expect(screen.queryByText('Machine Deployments')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'More actions'}));
  expect(await screen.findByRole('menuitem', {name: 'Disconnect Cluster'})).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', {name: 'Delete Cluster'})).not.toBeInTheDocument();
  await user.click(screen.getByRole('menuitem', {name: 'Edit Connection'}));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Kubeconfig/, 'kind: Config');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the mine cluster')).toBeInTheDocument();
  expect(sent[0]!.body).toEqual({name: 'mine', kubeconfig: btoa('kind: Config')});
});

it('does not let viewers change a cluster', async () => {
  server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));
  mockExternal(GKE, {'/machinedeployments': [POOL]});
  openPage(PAGE);
  await screen.findByRole('row', {name: /pool-1/});
  for (const name of ['Add Machine Deployment', 'Update Machine Deployment', 'Delete Machine Deployment']) {
    expect(screen.getByRole('button', {name})).toBeDisabled();
  }
  expect(screen.queryByRole('button', {name: 'Change Version'})).not.toBeInTheDocument();
});

const POOL_API = `${API}/machinedeployments/pool-1`;
const mockPool = (): void =>
  answer({
    [POOL_API]: POOL,
    [`${POOL_API}/nodes`]: [{id: 'n1', name: 'node-1', status: {}}],
    [`${POOL_API}/nodes/events`]: [],
    [`${POOL_API}/nodes/metrics`]: [],
    [`${POOL_API}/upgrades`]: [{version: '1.33.1'}],
  });

it('updates and deletes a node pool', async () => {
  mockExternal(GKE);
  mockPool();
  const patched = record('patch', POOL_API);
  const deleted = record('delete', POOL_API);
  const user = userEvent.setup();
  const router = openPage(`${PAGE}/md/pool-1`);
  expect(await screen.findByRole('row', {name: /node-1/})).toHaveTextContent('Provisioning');

  await user.click(screen.getByRole('button', {name: 'Update Machine Deployment'}));
  let dialog = await screen.findByRole('dialog');
  await choose(user, dialog, /^Kubelet Version/, '1.33.1');
  expect(within(dialog).getByLabelText(/^Replicas/)).toBeDisabled();
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Updated the pool-1 machine deployment')).toBeInTheDocument();
  expect(patched).toEqual([{url: POOL_API, body: {spec: {template: {versions: {kubelet: '1.33.1'}}}}}]);

  await user.click(screen.getByRole('button', {name: 'Delete Machine Deployment'}));
  dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Delete Node Pool');
  await user.click(within(dialog).getByRole('button', {name: 'Delete'}));
  await waitFor(() => expect(router.state.location.pathname).toBe(PAGE));
  expect(deleted).toHaveLength(1);
});

it('shows machines of KubeOne that are older than the cluster', async () => {
  mockExternal(
    {name: 'metal', cloud: {kubeOne: {providerName: 'hetzner'}}, spec: {version: '1.33.1'}, status: {state: 'Running'}},
    {'/machinedeployments': [{...POOL, phase: undefined}]},
  );
  mockPool();
  const user = userEvent.setup();
  openPage('/projects/p1/clusters/kubeoneclusters/x1');
  const row = await screen.findByRole('row', {name: /pool-1/});
  expect(row).toHaveTextContent('Update needed');
  expect(screen.queryByRole('button', {name: 'Add Machine Deployment'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Delete Machine Deployment'})).not.toBeInTheDocument();
  await user.click(within(row).getByRole('link'));
  expect(await screen.findByText(/Please update machine deployment version/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Update Machine Deployment'}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByLabelText(/^Replicas/)).not.toBeInTheDocument();
});

it('sends either the number of nodes or the version', () => {
  expect(deploymentPatch(POOL, {replicas: 3, version: '1.32.4'})).toEqual({spec: {replicas: 3}});
  expect(deploymentPatch({...POOL, cloud: {eks: {}}}, {replicas: 2, version: '1.33.1'})).toEqual({
    spec: {template: {versions: {kubelet: '1.33'}}},
  });
});

it.each<[string, ExternalCluster, string, string]>([
  ['the node pools', GKE, PAGE, '/machinedeployments'],
  ['the nodes', {...GKE, cloud: {bringYourOwn: {}}}, PAGE, '/nodes'],
  ['the nodes of a pool', GKE, `${PAGE}/md/pool-1`, '/machinedeployments/pool-1/nodes'],
  [
    'the machines of KubeOne',
    {...GKE, cloud: {kubeOne: {providerName: 'hetzner'}}},
    '/projects/p1/clusters/kubeoneclusters/x1',
    '/machinedeployments',
  ],
])('shows why %s cannot be loaded', async (_, cluster, page, path) => {
  mockExternal(cluster);
  mockPool();
  server.use(http.get(`*${API}${path}`, () => new HttpResponse(null, {status: 403}), {once: true}));
  const user = userEvent.setup();
  openPage(page);
  const retry = await screen.findByRole('button', {name: 'Retry'});
  expect(screen.queryByText(/No (machine deployments|nodes) available/)).not.toBeInTheDocument();
  await user.click(retry);
  await waitFor(() => expect(screen.queryByRole('button', {name: 'Retry'})).not.toBeInTheDocument());
});
