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
import type {ReactNode} from 'react';
import {FormProvider, useForm, useWatch} from 'react-hook-form';
import {beforeEach, describe, expect, it} from 'vitest';
import type {Application, Cluster, Datacenter, Node} from '@/api/generated';
import {fill} from '@/test/forms';
import {openPage, renderPart} from '@/test/render';
import {answer, record} from '@/test/requests';
import {server} from '@/test/server';
import {CloudContext} from '../providers/cloud';
import {API, CLUSTER, clusterAnswers} from '../test-cluster';
import {ClusterMachines} from './cluster-machines';
import {deploymentStatus} from './data';
import {NodesFields, useNodeDefaults, type NodesValues} from './form';
import {formatMemory} from './node-list';
import {deploymentOf, SETTINGS} from './test-deployment';

const cluster: Cluster = {
  ...CLUSTER,
  spec: {...CLUSTER.spec, version: '1.33.4' as never, cloud: {dc: 'fra', hetzner: {network: 'net-1'}}},
};
const DEPLOYMENT = deploymentOf('hetzner', {type: 'cx32', network: 'net-1'});
const NODE: Node = {
  id: 'machine-pool-1-abc',
  name: 'pool-1-abc',
  spec: {
    cloud: {hetzner: {type: 'cx32', network: ''}},
    operatingSystem: {ubuntu: {}},
    versions: {kubelet: '1.32.8'},
    sshUserName: 'root',
  },
  status: {
    addresses: [
      {type: 'InternalIP', address: '10.0.0.5'},
      {type: 'ExternalIP', address: '1.2.3.4'},
    ],
    capacity: {cpu: '4', memory: '8388608Ki'},
    nodeInfo: {kubeletVersion: 'v1.32.8', kernelVersion: '6.8'},
  },
};
const user = userEvent.setup();

beforeEach(() => {
  const size = (name: string, cores: number): JsonBodyType => ({name, cores, memory: cores * 2, disk: 40});
  clusterAnswers({
    '': cluster as JsonBodyType,
    '/machinedeployments': [DEPLOYMENT] as JsonBodyType,
    '/nodes': [],
    '/applicationinstallations': [],
    '/operatingsystemprofiles': ['ubuntu', 'rockylinux'].map(os => ({
      name: `osp-${os}`,
      operatingSystem: os,
      supportedCloudProviders: ['hetzner'],
    })),
    '/providers/hetzner/sizes': {standard: [size('cx22', 2), size('cx32', 4)], dedicated: []},
    '/machinedeployments/pool-1': DEPLOYMENT as JsonBodyType,
    '/machinedeployments/pool-1/nodes': [NODE] as JsonBodyType,
    '/machinedeployments/pool-1/nodes/events': [
      {type: 'Normal', message: 'Machine created', involvedObject: {name: 'pool-1-abc', type: 'Machine'}},
    ],
    '/machinedeployments/pool-1/nodes/metrics': [
      {
        name: 'pool-1-abc',
        cpuTotalMillicores: 500,
        cpuAvailableMillicores: 4000,
        memoryTotalBytes: 1000,
        memoryAvailableBytes: 8000,
      },
    ],
  });
  answer({
    '/api/v1/dc': [{metadata: {name: 'fra'}, spec: {seed: 'eu', provider: 'hetzner', hetzner: {}}}],
    '/api/v1/labels/system': {nodedeployment: ['system/reserved']},
    '/api/v1/upgrades/node': [{version: '1.32.8'}, {version: '1.33.4'}],
  });
});

const showList = (): void => renderPart(<ClusterMachines projectId="p1" cluster={cluster} />, {settings: SETTINGS});

async function openAction(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole('button', {name});
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  return screen.findByRole(/Delete|Restart/.test(name) ? 'alertdialog' : 'dialog');
}

/** The first values depend on lists that arrive later. */
const hasSelected = async (area: HTMLElement, label: RegExp, value: string | RegExp): Promise<void> =>
  waitFor(() => {
    const field = within(area).getByRole('combobox', {name: label});
    expect((field as HTMLInputElement).value || field.textContent).toMatch(value);
  });

describe('Machine deployments of a cluster', () => {
  it('shows why they cannot be loaded', async () => {
    server.use(http.get(`*${API}/machinedeployments`, () => new HttpResponse(null, {status: 403}), {once: true}));
    showList();
    const retry = await screen.findByRole('button', {name: 'Retry'});
    expect(screen.queryByText('No machine deployments available.')).not.toBeInTheDocument();
    await user.click(retry);
    expect(await screen.findByRole('row', {name: /pool-1/})).toBeVisible();
  });

  it('adds one', async () => {
    const sent = record('post', `${API}/machinedeployments`);
    showList();
    const dialog = await openAction('Add Machine Deployment');
    await within(dialog).findByLabelText(/^Replicas/);
    await hasSelected(dialog, /kubelet Version/, '1.33.4');
    await hasSelected(dialog, /Operating System Profile/, 'osp-ubuntu');
    await user.click(within(dialog).getByRole('button', {name: 'Generate name'}));
    const name = within(dialog).getByLabelText<HTMLInputElement>('Name').value;
    expect(name).toMatch(/^[a-z]+-[a-z]+$/);
    // Autoscaling needs an application.
    expect(within(dialog).getByLabelText(/Min Replicas/)).toBeDisabled();
    await user.click(within(dialog).getByRole('button', {name: 'Rocky Linux'}));
    await hasSelected(dialog, /Operating System Profile/, 'osp-rockylinux');
    await user.click(within(dialog).getByRole('button', {name: 'Add Machine Deployment'}));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toMatchObject({
      name,
      annotations: {'k8c.io/operating-system-profile': 'osp-rockylinux'},
      spec: {
        replicas: 2,
        template: {
          cloud: {hetzner: {type: 'cx22', network: 'net-1'}},
          operatingSystem: {rockylinux: {distUpgradeOnBoot: false}},
          versions: {kubelet: '1.33.4'},
        },
      },
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('edits one, and warns only when machines are replaced', async () => {
    const sent = record('patch', `${API}/machinedeployments/pool-1`);
    showList();
    const dialog = await openAction('Edit Machine Deployment');
    await within(dialog).findByLabelText(/^Replicas/);
    await hasSelected(dialog, /Operating System Profile/, 'osp-ubuntu');
    await hasSelected(dialog, /^Node Type/, /cx32/);
    await fill(user, dialog, /^Replicas/, '5');
    expect(within(dialog).queryByText(/Nodes will be recreated/)).not.toBeInTheDocument();
    // Protected annotations are visible, hidden ones are not.
    expect(within(dialog).getAllByText('kubermatic.io/protected: p')[0]).toBeVisible();
    expect(within(dialog).queryByText(/kubermatic.io\/hidden/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', {name: /Remove.*drop/}));
    expect(within(dialog).getByText(/Nodes will be recreated/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({spec: {replicas: 5, template: {labels: {drop: null}}}});
    expect(await screen.findByText('Updated the pool-1 machine deployment')).toBeVisible();
  });

  it('restarts and deletes one', async () => {
    const restarted = record('post', `${API}/machinedeployments/pool-1/restart`);
    const deleted = record('delete', `${API}/machinedeployments/pool-1`);
    showList();
    await user.click(within(await openAction('Restart Machine Deployment')).getByRole('button', {name: 'Restart'}));
    await waitFor(() => expect(restarted).toEqual([{url: `${API}/machinedeployments/pool-1/restart`, body: {}}]));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.click(within(await openAction('Delete Machine Deployment')).getByRole('button', {name: 'Delete'}));
    await waitFor(() => expect(deleted).toHaveLength(1));
  });

  it('does not add machines that would exceed the quota', async () => {
    answer({'/api/v2/projects/p1/quota': {quota: {cpu: 6}, status: {globalUsage: {cpu: 4}}}});
    const calculated = record('post', '/api/v2/projects/p1/quotacalculation', {calculatedQuota: {cpu: 8}});
    showList();
    const dialog = await openAction('Add Machine Deployment');
    expect(await within(dialog).findByText('The estimated quota will exceed project quota.')).toBeVisible();
    expect(calculated.at(-1)!.body).toEqual({
      replicas: 2,
      hetznerSize: {name: 'cx22', cores: 2, memory: 4, disk: 40},
    });
    expect(within(dialog).getByRole('button', {name: 'Add Machine Deployment'})).toBeDisabled();
  });
});

describe('Machines of a new cluster', () => {
  function Wizard(): ReactNode {
    const datacenter: Datacenter = {metadata: {name: 'fra'}, spec: {seed: 'eu'}};
    const defaults = useNodeDefaults({provider: 'hetzner', datacenter, projectId: 'p1'});
    return defaults && <WizardForm defaults={defaults} datacenter={datacenter} />;
  }

  function WizardForm({defaults, datacenter}: {defaults: NodesValues; datacenter: Datacenter}): ReactNode {
    const form = useForm({defaultValues: {nodes: defaults, applications: [] as Application[]}});
    const {nodes, applications} = useWatch({control: form.control});
    return (
      <CloudContext value={{projectId: 'p1', datacenter, spec: {}, dualStack: false}}>
        <FormProvider {...form}>
          <NodesFields provider="hetzner" mode="wizard" />
        </FormProvider>
        <output aria-label="values">
          {JSON.stringify([applications?.map(({spec}) => spec?.applicationRef?.name), nodes?.minReplicas, nodes?.osp])}
        </output>
      </CloudContext>
    );
  }

  it('installs the autoscaler with the cluster', async () => {
    const definition = {name: 'cluster-autoscaler', spec: {versions: [{version: '1.0.0'}], defaultValues: {}}};
    answer({
      '/api/v2/applicationdefinitions': [definition],
      '/api/v2/applicationdefinitions/cluster-autoscaler': definition,
      '/api/v2/applicationsettings': {},
      '/api/v2/seeds/eu/operatingsystemprofiles': [
        {name: 'osp-ubuntu', operatingSystem: 'ubuntu', supportedCloudProviders: ['hetzner']},
      ],
      '/api/v2/projects/p1/providers/hetzner/sizes': {standard: [], dedicated: []},
      '/api/v2/providers/hetzner/sizes': {standard: [], dedicated: []},
    });
    renderPart(<Wizard />, {settings: SETTINGS});
    const enable = await screen.findByRole('checkbox', {name: 'Enable Cluster Autoscaler Application'});
    await waitFor(() => expect(enable).toBeEnabled());
    expect(screen.getByLabelText(/Min Replicas/)).toBeDisabled();
    await user.click(enable);
    await fill(user, document.body, /Min Replicas/, '1');
    await waitFor(() =>
      expect(screen.getByRole('status', {name: 'values'})).toHaveTextContent('[["cluster-autoscaler"],1,"osp-ubuntu"]'),
    );
    await user.click(enable);
    expect(screen.getByRole('status', {name: 'values'})).toHaveTextContent('[[],null,"osp-ubuntu"]');
  });
});

describe('Page of a machine deployment', () => {
  it('shows its nodes, and deletes one', async () => {
    const deleted = record('delete', `${API}/machinedeployments/nodes/machine-pool-1-abc`);
    openPage('/projects/p1/clusters/c1/md/pool-1', {settings: SETTINGS});
    expect(await screen.findByRole('heading', {name: 'pool-1'})).toBeVisible();
    expect(screen.queryByText(/kubermatic.io\/hidden/)).not.toBeInTheDocument();
    expect(await screen.findByText('Machine created')).toBeVisible();

    await user.click(await screen.findByRole('button', {name: 'pool-1-abc'}));
    const details = await screen.findByRole('dialog');
    expect(within(details).getByText('4 CPU, 8 Gi')).toBeVisible();
    expect(within(details).getByText('root')).toBeVisible();
    expect(await within(details).findByText('500 / 4000 millicores')).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(within(await openAction('Delete Node')).getByRole('button', {name: 'Delete'}));
    await waitFor(() => expect(deleted).toHaveLength(1));
  });
});

it('describes machines', () => {
  const status = (availableReplicas: number, updatedReplicas: number): string =>
    deploymentStatus({spec: DEPLOYMENT.spec, status: {availableReplicas, updatedReplicas}}).text;
  expect([status(3, 3), status(3, 1), status(1, 3)]).toEqual(['Running', 'Updating', 'Provisioning']);
  expect(formatMemory('16393244Ki')).toBe('15.63 Gi');
});
