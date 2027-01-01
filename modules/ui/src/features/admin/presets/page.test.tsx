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
import type {JsonBodyType} from 'msw';
import {beforeEach, describe, expect, it} from 'vitest';
import {encodeBase64} from '@/lib/base64';
import {fill} from '@/test/forms';
import {answer, record} from '@/test/requests';
import {openAdminPage} from '../test-helpers';
import {PRESET_PROVIDERS} from './providers';

const NAMES = Object.keys(PRESET_PROVIDERS).filter(name => !['aks', 'eks', 'gke'].includes(name));

beforeEach(() =>
  answer({
    '/api/v1/dc': NAMES.map(name => ({metadata: {name: `${name}-dc`}, spec: {provider: name, seed: 'europe'}})),
    '/api/v2/presets': {
      items: [
        {
          name: 'team',
          enabled: true,
          providers: [
            {name: 'aws', enabled: true},
            {name: 'gcp', enabled: false},
          ],
        },
      ],
    },
    '/api/v2/presets/team/stats': {associatedClusters: 1, associatedClusterTemplates: 2},
  }),
);

async function openAction(user: UserEvent, action: string): Promise<void> {
  openAdminPage('/settings/presets');
  await screen.findByRole('cell', {name: '2'});
  await user.click(screen.getByRole('button', {name: 'Actions for team'}));
  await user.click(await screen.findByRole('menuitem', {name: action}));
}

describe('list', () => {
  it('shows presets, and hides one', async () => {
    const sent = record('put', '/api/v2/presets/team/status');
    const user = userEvent.setup();
    openAdminPage('/settings/presets');
    expect(await screen.findByRole('row', {name: /team AWS\s*Google Cloud.*1 2/})).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name: /^Shown/}));
    expect(await screen.findByText('Disabled the team preset')).toBeInTheDocument();
    expect(sent).toEqual([{url: '/api/v2/presets/team/status', body: {enabled: false}}]);
  });

  it('filters by provider and datacenter', async () => {
    answer({'/api/v2/providers/aws/presets': {items: []}});
    const user = userEvent.setup();
    openAdminPage('/settings/presets');
    expect(await screen.findByRole('row', {name: /team/})).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', {name: 'Provider'}));
    await user.click(await screen.findByRole('option', {name: 'AWS'}));
    await user.click(await screen.findByRole('combobox', {name: 'Datacenter'}));
    await user.click(await screen.findByRole('option', {name: 'aws-dc'}));
    expect(await screen.findByText('No presets available.')).toBeInTheDocument();
  });

  it('enables a provider', async () => {
    const sent = record('put', '/api/v2/presets/team/status');
    const user = userEvent.setup();
    await openAction(user, 'Edit Preset');
    const dialog = await screen.findByRole('dialog', {name: 'Edit Preset'});
    await user.click(within(dialog).getByRole('switch', {name: 'Google Cloud'}));
    expect(await screen.findByText('Enabled the gcp provider for the preset team')).toBeInTheDocument();
    expect(sent).toEqual([{url: '/api/v2/presets/team/status?provider=gcp', body: {enabled: true}}]);
  });

  it('shows what uses a preset', async () => {
    answer({
      '/api/v2/presets/team/linkages': {
        clusters: [{clusterId: 'c1', clusterName: 'web', projectId: 'p1', projectName: 'Shop', provider: 'aws'}],
        clusterTemplates: [
          {templateId: 't1', templateName: 'base', projectId: 'p1', projectName: 'Shop', provider: 'gcp'},
        ],
      },
    });
    const user = userEvent.setup();
    await openAction(user, 'View Linkages');
    const table = await screen.findByRole('table', {name: 'Preset Usages'});
    expect(await within(table).findByRole('link', {name: 'web'})).toHaveAttribute('href', '/projects/p1/clusters/c1');
    expect(within(table).getByRole('row', {name: 'Template base Shop Google Cloud'})).toBeInTheDocument();
  });

  it('warns about the usages before it deletes a preset', async () => {
    const sent = record('delete', '/api/v2/presets/team');
    const user = userEvent.setup();
    await openAction(user, 'Delete Preset');
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/linked to 1 cluster and 2 cluster templates/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', {name: 'Delete'}));
    expect(await screen.findByText('Deleted the team preset')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });
});

type Case = [provider: string, label: string, credentials: string, inputs: Record<string, string>, spec: JsonBodyType];

const ACCOUNT = '{"type": "service_account"}';
const AZURE_APP = {'Tenant ID': 't', 'Subscription ID': 's', 'Client ID': 'c', 'Client Secret': 'x'};
const AZURE_SPEC = {tenantID: 't', subscriptionID: 's', clientID: 'c', clientSecret: 'x'};
const AWS_KEYS = {'Access Key ID': 'id', 'Secret Access Key': 'key'};
const USER = {Username: 'u', Password: 'p'};
const OPENSTACK = {network: 'net', securityGroups: '', floatingIPPool: '', routerID: '', subnetID: ''};

const CASES: Case[] = [
  ['aks', 'AKS', '', AZURE_APP, AZURE_SPEC],
  [
    'alibaba',
    'Alibaba',
    '',
    {'Access Key ID': 'id', 'Access Key Secret': 'key'},
    {accessKeyID: 'id', accessKeySecret: 'key'},
  ],
  ['anexia', 'Anexia', '', {Token: 't'}, {token: 't'}],
  [
    'aws',
    'AWS',
    '',
    {...AWS_KEYS, 'VPC ID': 'vpc'},
    {
      accessKeyID: 'id',
      secretAccessKey: 'key',
      vpcID: 'vpc',
      routeTableID: '',
      instanceProfileName: '',
      securityGroupID: '',
      roleARN: '',
    },
  ],
  [
    'azure',
    'Azure',
    '',
    {...AZURE_APP, VNet: 'net'},
    {
      ...AZURE_SPEC,
      loadBalancerSKU: '',
      resourceGroup: '',
      vnetResourceGroup: '',
      vnet: 'net',
      subnet: '',
      routeTable: '',
      securityGroup: '',
    },
  ],
  ['baremetal', 'Baremetal', '', {Kubeconfig: 'kind: Config'}, {tinkerbell: {kubeconfig: 'kind: Config'}}],
  ['digitalocean', 'DigitalOcean', '', {Token: 't'}, {token: 't'}],
  ['eks', 'EKS', '', {...AWS_KEYS, Region: 'eu'}, {accessKeyID: 'id', secretAccessKey: 'key', region: 'eu'}],
  [
    'gcp',
    'Google Cloud',
    '',
    {'Service Account': ACCOUNT, Network: 'n'},
    {serviceAccount: encodeBase64(ACCOUNT), network: 'n', subnetwork: ''},
  ],
  ['gke', 'GKE', '', {'Service Account': encodeBase64(ACCOUNT)}, {serviceAccount: encodeBase64(ACCOUNT)}],
  ['hetzner', 'Hetzner', '', {Token: 't'}, {token: 't'}],
  [
    'kubevirt',
    'KubeVirt',
    '',
    {Kubeconfig: 'kind: Config', Subnets: 'a b'},
    {kubeconfig: 'kind: Config', subnets: ['a', 'b']},
  ],
  [
    'nutanix',
    'Nutanix',
    '',
    {
      ...USER,
      'Cluster Name': 'c',
      'CSI Username': 'cu',
      'CSI Password': 'cp',
      'CSI Endpoint': 'ce',
      'CSI Port': '9440',
    },
    {
      username: 'u',
      password: 'p',
      proxyURL: '',
      clusterName: 'c',
      projectName: '',
      csiUsername: 'cu',
      csiPassword: 'cp',
      csiEndpoint: 'ce',
      csiPort: 9440,
    },
  ],
  [
    'openstack',
    'Openstack',
    '',
    {...USER, 'Project ID': 'pid', Domain: 'd', Network: 'net'},
    {username: 'u', password: 'p', projectID: 'pid', domain: 'd', ...OPENSTACK},
  ],
  [
    'openstack',
    'Openstack',
    'Application Credentials',
    {'Application Credential ID': 'id', 'Application Credential Secret': 'key', Network: 'net'},
    {applicationCredentialID: 'id', applicationCredentialSecret: 'key', ...OPENSTACK},
  ],
  [
    'vmwareclouddirector',
    'VMware Cloud Director',
    '',
    {...USER, Organization: 'o', VDC: 'v', 'Organization VDC Networks': 'n1'},
    {username: 'u', password: 'p', organization: 'o', vdc: 'v', ovdcNetworks: ['n1']},
  ],
  [
    'vmwareclouddirector',
    'VMware Cloud Director',
    'API Token',
    {'API Token': 't', Organization: 'o', VDC: 'v', 'Organization VDC Networks': 'n1'},
    {apiToken: 't', organization: 'o', vdc: 'v', ovdcNetworks: ['n1']},
  ],
  [
    'vsphere',
    'VSphere',
    '',
    {...USER, Datastore: 'ds'},
    {
      username: 'u',
      password: 'p',
      networks: [],
      datastore: 'ds',
      datastoreCluster: '',
      resourcePool: '',
      basePath: '',
    },
  ],
];

const field = (label: string): RegExp => new RegExp(`^${label}\\*?$`);

describe('wizard', () => {
  it('has a test for every provider', () => {
    expect(new Set(CASES.map(([provider]) => provider))).toEqual(new Set(Object.keys(PRESET_PROVIDERS)));
  });

  it.each(CASES)('creates a preset for %s (%s %s)', async (provider, label, credentials, inputs, spec) => {
    const sent = record('post', `/api/v2/providers/${provider}/presets`);
    const user = userEvent.setup();
    openAdminPage('/settings/presets');
    await user.click(await screen.findByRole('button', {name: 'Create Preset'}));
    const dialog = await screen.findByRole('dialog', {name: 'Create Preset'});
    await fill(user, dialog, /^Preset Name/, 'new');
    await user.click(within(dialog).getByRole('button', {name: 'Next'}));
    await user.click(await within(dialog).findByRole('button', {name: label}));
    if (credentials) {
      await user.click(await within(dialog).findByRole('button', {name: credentials}));
    }
    for (const [name, value] of Object.entries(inputs)) {
      await fill(user, dialog, field(name), value);
    }
    await user.click(within(dialog).getByRole('button', {name: 'Create'}));
    expect(await screen.findByText('Created the new preset')).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({metadata: {name: 'new'}, spec: {enabled: true, [provider]: spec}});
  });

  it('sends the restrictions, and nothing of a provider that was left', async () => {
    const sent = record('post', '/api/v2/providers/openstack/presets');
    const user = userEvent.setup();
    openAdminPage('/settings/presets');
    await user.click(await screen.findByRole('button', {name: 'Create Preset'}));
    const dialog = await screen.findByRole('dialog', {name: 'Create Preset'});
    await fill(user, dialog, /^Preset Name/, 'Not valid');
    await user.click(within(dialog).getByRole('button', {name: 'Next'}));
    expect(await within(dialog).findByText(/^Preset name can only contain/)).toBeInTheDocument();
    await fill(user, dialog, /^Preset Name/, 'new');
    await fill(user, dialog, 'Restrict to Domains and Emails', 'nothing');
    expect(await within(dialog).findByText(/valid domain like/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', {name: 'Remove nothing'}));
    await fill(user, dialog, 'Restrict to Domains and Emails', 'example.com kim@example.com');
    await user.click(within(dialog).getByRole('combobox', {name: 'Restrict Preset to Projects'}));
    await user.click(await screen.findByRole('option', {name: 'Shop'}));
    await user.tab();
    await user.click(await within(dialog).findByRole('checkbox', {name: 'Hide upon creation'}));
    await user.click(within(dialog).getByRole('button', {name: 'Next'}));

    await user.click(await within(dialog).findByRole('button', {name: 'Hetzner'}));
    await fill(user, dialog, field('Token'), 'secret');
    expect(within(dialog).getByLabelText(field('Token'))).toHaveAttribute('type', 'password');
    await user.click(within(dialog).getByRole('button', {name: 'Back'}));
    await user.click(await within(dialog).findByRole('button', {name: 'Openstack'}));

    await user.click(within(dialog).getByRole('button', {name: 'Create'}));
    // Username, password, project, project ID and domain.
    expect(await within(dialog).findAllByText('Required')).toHaveLength(5);
    await fill(user, dialog, field('Username'), 'u');
    await fill(user, dialog, field('Password'), 'p');
    await fill(user, dialog, field('Project'), 'shop');
    expect(within(dialog).getByLabelText(field('Project ID'))).toBeDisabled();
    await fill(user, dialog, field('Domain'), 'd');
    await user.click(within(dialog).getByRole('checkbox', {name: 'Customizable Preset'}));
    await user.type(within(dialog).getByRole('combobox', {name: 'Restrict to Datacenter'}), 'openstack');
    await user.click(await screen.findByRole('option', {name: 'openstack-dc'}));
    await user.click(within(dialog).getByRole('button', {name: 'Create'}));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      metadata: {name: 'new'},
      spec: {
        enabled: false,
        requiredEmails: ['example.com', 'kim@example.com'],
        projects: ['p1'],
        openstack: {
          username: 'u',
          password: 'p',
          project: 'shop',
          domain: 'd',
          ...OPENSTACK,
          network: '',
          isCustomizable: true,
          datacenter: 'openstack-dc',
        },
      },
    });
  });

  it('adds a provider to a preset', async () => {
    const sent = record('put', '/api/v2/providers/hetzner/presets');
    const user = userEvent.setup();
    await openAction(user, 'Add Provider');
    const dialog = await screen.findByRole('dialog', {name: 'Add Preset Provider'});
    expect(within(dialog).queryByRole('button', {name: 'AWS'})).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', {name: 'Hetzner'}));
    await fill(user, dialog, field('Token'), 't');
    await user.click(within(dialog).getByRole('button', {name: 'Add'}));
    expect(await screen.findByText('Updated the team preset')).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({metadata: {name: 'team'}, spec: {hetzner: {token: 't'}}});
  });

  it('offers only the providers of the preset to edit', async () => {
    const user = userEvent.setup();
    await openAction(user, 'Edit Provider');
    const dialog = await screen.findByRole('dialog', {name: 'Edit Preset Provider'});
    expect(within(dialog).getByRole('button', {name: 'AWS'})).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', {name: 'Hetzner'})).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', {name: 'AWS'}));
    expect(await within(dialog).findByRole('button', {name: 'Save Changes'})).toBeInTheDocument();
  });
});
