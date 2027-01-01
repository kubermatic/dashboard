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

import {act, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {vmwareclouddirector} from './vmwareclouddirector';

const NAME = 'vmwareclouddirector';
const answers = {
  networks: [{name: 'production'}, {name: 'staging'}],
  storageprofiles: [{name: 'production'}],
  catalogs: [{name: 'production'}, {name: 'other'}],
  production: [{name: 'production'}, {name: 'flatcar-1'}],
  other: [{name: 'old'}],
  computepolicies: [
    {name: 'production', isSizingOnly: true},
    {name: 'near', isSizingOnly: false},
  ],
};
const datacenter = {
  vmwareclouddirector: {
    catalog: 'production',
    storageProfile: 'production',
    templates: {ubuntu: 'production', flatcar: 'flatcar-1'},
  },
};
const min = {
  username: 'username-x',
  password: 'password-x',
  organization: 'organization-x',
  vdc: 'vdc-x',
  ovdcNetworks: ['production'],
};
const context = {
  preset: {name: 'my-preset', providers: [{name: NAME, vmwareCloudDirector: {ovdcNetworks: ['net-1', 'net-2']}}]},
};
const nodeSpec = {
  cpus: 2,
  cpuCores: 1,
  memoryMB: 2048,
  diskSizeGB: 20,
  diskIOPS: 100,
  ipAllocationMode: 'DHCP',
  catalog: 'production',
  template: 'production',
  network: 'staging',
  additionalNetworks: ['production'],
  storageProfile: 'production',
  vapp: 'my-vapp',
  metadata: {team: 'a'},
};

describe('VMware Cloud Director', () => {
  it.each<[RecordingMode, object]>([
    ['min', min],
    ['full', min],
    ['preset', {}],
  ])('sends the same requests as the classic UI (%s)', async (mode, cloud) => {
    const {body, lookups} = recording(NAME, mode);
    const view = renderProvider(NAME, vmwareclouddirector, {
      cloud,
      os: 'ubuntu',
      datacenter,
      answers,
      ...(mode === 'preset' && {context}),
    });
    await view.ready();
    if (mode === 'full') {
      await choose(userEvent.setup(), document.body, 'Sizing Policy', 'production');
    }
    await waitFor(() => expect(view.cloudSpec()).toMatchObject({csi: {storageProfile: 'production'}}));
    const nodes = withoutEmpty(body.nodeDeployment?.spec?.template.cloud.vmwareclouddirector);

    expect(withoutEmpty(view.cloudSpec())).toEqual(withoutEmpty(body.cluster?.spec?.cloud?.vmwareclouddirector));
    expect(withoutEmpty(view.nodeSpec())).toEqual(nodes);
    await waitFor(() => expect(withoutEmpty(view.quota())).toEqual({vmDirectorNodeSpec: nodes}));
    await waitFor(() => expect(distinctLookups(view.lookups, NAME)).toEqual(distinctLookups(lookups, NAME)));
  });

  it('uses an API token instead of a user', async () => {
    const user = userEvent.setup();
    const view = renderProvider(NAME, vmwareclouddirector, {cloud: min, os: 'ubuntu', datacenter, answers});
    await view.ready();
    view.lookups.length = 0;
    await user.click(screen.getByRole('button', {name: 'API Token'}));
    expect(screen.queryByLabelText(/Username/)).not.toBeInTheDocument();
    await fill(user, document.body, /API Token/, 'token-x');
    expect(view.cloudSpec()).toMatchObject({apiToken: 'token-x', organization: 'organization-x'});
    expect(view.cloudSpec()).not.toHaveProperty('username');
    await waitFor(() => expect(view.lookups.length).toBeGreaterThan(0));
    expect(view.lookups[0]![1]).toEqual({apitoken: 'token-x', organization: 'organization-x', vdc: 'vdc-x'});
  });

  it('checks the settings of the cluster', () => {
    const {schema, presetSchema, defaults} = vmwareclouddirector.cluster;
    const invalid = (values: object, from = schema) =>
      from.safeParse({...defaults, ...values}).error?.issues.map(({path}) => path[0]) ?? [];
    const csi = {storageProfile: 'production'};
    expect(invalid({})).toEqual(['storageProfile', 'username', 'password', 'organization', 'vdc', 'ovdcNetworks']);
    expect(invalid({...min, ...csi})).toEqual([]);
    expect(invalid({...min, ...csi, credentials: 'token'})).toEqual(['apiToken']);
    expect(invalid({...min, csiDisabled: true})).toEqual([]);
    expect(invalid({}, presetSchema)).toEqual(['storageProfile']);
  });

  it('has no CSI settings when the driver is disabled', async () => {
    const view = renderProvider(NAME, vmwareclouddirector, {
      cloud: min,
      os: 'ubuntu',
      datacenter,
      answers,
      context: {csiDisabled: true},
    });
    await view.ready();
    expect(screen.queryByText('CSI Driver Settings')).not.toBeInTheDocument();
    expect(view.cloudSpec()).not.toHaveProperty('csi');
  });

  it('follows the networks of the cluster and the allowed IP allocation modes', async () => {
    const user = userEvent.setup();
    const view = renderProvider(NAME, vmwareclouddirector, {
      cloud: {...min, ovdcNetworks: ['production', 'staging']},
      os: 'ubuntu',
      datacenter,
      answers,
      settings: {providerConfiguration: {vmwareCloudDirector: {ipAllocationModes: ['POOL']}}},
    });
    await view.ready();
    await choose(user, document.body, 'Additional Networks', 'staging');
    await user.keyboard('{Escape}');
    expect(view.nodeSpec()).toMatchObject({
      ipAllocationMode: 'POOL',
      network: 'production',
      additionalNetworks: ['staging'],
    });
    // The main network cannot be an additional one too.
    await choose(user, document.body, /^Network/, 'staging');
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({network: 'staging', additionalNetworks: []}));
    act(() => view.form().setValue('cloud.ovdcNetworks' as 'cloud', ['production']));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({network: 'production'}));
  });

  it('edits existing machines, and keeps what has no field', async () => {
    const user = userEvent.setup();
    const view = renderProvider(NAME, vmwareclouddirector, {
      cloud: {ovdcNetworks: ['production', 'staging']},
      os: 'ubuntu',
      datacenter,
      clusterId: 'c1',
      nodeSpec,
      answers,
    });
    await waitFor(() => expect(view.lookups).toHaveLength(4));
    const path = `/api/v2/projects/p1/clusters/c1/providers/${NAME}`;
    expect(view.lookups.map(([url]) => url).toSorted()).toEqual([
      `${path}/catalogs`,
      `${path}/computepolicies`,
      `${path}/storageprofiles`,
      `${path}/templates/production`,
    ]);
    expect(view.nodeSpec()).toEqual(nodeSpec);

    act(() => view.form().setValue('nodes.os', 'flatcar'));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({template: 'flatcar-1'}));
    await choose(user, document.body, /Catalog/, 'other');
    await waitFor(() => expect(view.nodeSpec()).not.toHaveProperty('template'));
  });
});
