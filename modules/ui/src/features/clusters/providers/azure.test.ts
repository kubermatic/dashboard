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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {choose} from '@/test/forms';
import {describe, expect, it} from 'vitest';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {azure} from './azure';

const APP = {
  clientID: 'clientid-x',
  clientSecret: 'clientsecret-x',
  tenantID: 'tenantid-x',
  subscriptionID: 'subscriptionid-x',
};
const FULL = {
  ...APP,
  loadBalancerSKU: 'standard',
  resourceGroup: 'resource-group-x',
  vnetResourceGroup: 'vnet-resource-group-x',
  routeTable: 'route-table-x',
  securityGroup: 'security-group-x',
  vnet: 'virtualNetworks-1',
  subnet: 'subnet-x',
};
const DATACENTER = {azure: {location: 'westeurope'}};
const ANSWERS = {
  sizes: [
    {name: 'fast', numberOfCores: 4, memoryInMB: 8192, acceleratedNetworkingEnabled: true},
    {name: 'production', numberOfCores: 1, memoryInMB: 2048},
  ],
  availabilityzones: {zones: ['2', '1']},
  resourcegroups: {resourceGroups: []},
  routetables: {routeTables: []},
  securitygroups: {securityGroups: []},
  vnets: {virtualNetworks: []},
  subnets: {subnets: []},
};

describe('Azure', () => {
  it.each<[RecordingMode, object, object]>([
    ['min', APP, {size: 'production'}],
    ['full', FULL, {size: 'production', imageID: 'image-id-x'}],
    ['preset', {}, {size: 'production'}],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('azure', mode).body;
    const cloud = azure.cluster.toSpec({...azure.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.azure));
    expect(withoutEmpty(azure.nodes!.toSpec({...azure.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.azure),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: APP}],
    ['full', {cloud: FULL, nodeSpec: {size: '', imageID: 'image-id-x'}}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('azure', mode);
    const form = renderProvider('azure', azure, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.azure));
    await waitFor(() => expect(distinctLookups(form.lookups, 'azure')).toEqual(distinctLookups(lookups, 'azure')));
  });

  it('does not send parts of a resource group without the group', () => {
    const spec = azure.cluster.toSpec({...azure.cluster.defaults, ...FULL, resourceGroup: '', vnetResourceGroup: ''});
    expect(spec).toMatchObject({routeTable: '', securityGroup: '', vnet: '', subnet: ''});
  });

  it('offers zones and sizes that fit', async () => {
    const user = userEvent.setup();
    const form = renderProvider('azure', azure, {
      clusterId: 'c1',
      cloud: {assignAvailabilitySet: false},
      os: 'rhel',
      nodeSpec: {size: 'production', tags: {team: 'shop'}},
      datacenter: DATACENTER,
      answers: ANSWERS,
    });
    const url = '/api/v2/projects/p1/clusters/c1/providers/azure';
    await waitFor(() =>
      expect(form.lookups).toEqual(
        expect.arrayContaining([
          [`${url}/sizes`, {}],
          [`${url}/availabilityzones`, {skuname: 'production'}],
        ]),
      ),
    );
    await choose(user, document.body, 'Zone', '2');
    await user.click(screen.getByRole('checkbox', {name: 'Accelerated Networking'}));
    await waitFor(() =>
      expect(form.nodeSpec()).toEqual({
        size: 'fast',
        zones: ['2'],
        imageID: '',
        osDiskSize: 64,
        dataDiskSize: 0,
        assignPublicIP: false,
        enableAcceleratedNetworking: true,
        tags: {team: 'shop'},
      }),
    );
    expect(form.quota()).toEqual({
      diskSizeGB: 64,
      azureSize: {...ANSWERS.sizes[0], osDiskSizeInMB: 65536, resourceDiskSizeInMB: 0},
    });
  });

  it('has no zones in an availability set', async () => {
    const form = renderProvider('azure', azure, {
      cloud: {...APP, assignAvailabilitySet: true},
      datacenter: DATACENTER,
      answers: ANSWERS,
    });
    await form.ready();
    expect(screen.getByRole('combobox', {name: 'Zone'})).toBeDisabled();
    expect(form.lookups.some(([url]) => url.endsWith('availabilityzones'))).toBe(false);
  });
});
