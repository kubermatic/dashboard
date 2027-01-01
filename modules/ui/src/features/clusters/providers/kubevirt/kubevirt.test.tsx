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
import {kubevirt} from '.';
import {parseQuantity, toGigabytes} from './instancetypes';
import {defaults, schema, toSpec} from './values';

const UBUNTU = 'https://img.example.com/ubuntu-22.04';
const FLATCAR = 'https://img.example.com/flatcar-3815';

const small = {cpu: {guest: 2}, memory: {guest: '8Gi'}};
const gpu = {
  cpu: {guest: 8},
  memory: {guest: '32Gi'},
  gpus: [{deviceName: 'nvidia.com/A100'}, {deviceName: 'nvidia.com/A100'}],
  hostDevices: [{deviceName: 'intel.com/qat'}],
};
const answers = {
  vpcs: [{name: 'production'}, {name: 'staging'}],
  subnets: [{name: 'production', cidr: 'cidr-1'}, {name: 'staging'}],
  storageclasses: [{name: 'staging'}, {name: 'production'}],
  images: {standard: {operatingSystems: {ubuntu: {'22.04': UBUNTU}, flatcar: {'3815': FLATCAR}}}},
  instancetypes: {
    instancetypes: {
      kubermatic: [{name: 'standard-2', kind: 'VirtualMachineInstancetype', spec: JSON.stringify(small)}],
      custom: [{name: 'gpu-8', kind: 'VirtualMachineClusterInstancetype', spec: JSON.stringify(gpu)}],
    },
  },
  preferences: {preferences: {kubermatic: [{name: 'sockets', kind: 'VirtualMachinePreference', spec: '{}'}]}},
};
const existing = {
  cpus: '4',
  memory: '4Gi',
  primaryDiskOSImage: 'https://img.example.com/old',
  primaryDiskStorageClassName: 'retired',
  primaryDiskSize: '20Gi',
  subnet: 'staging',
};
const type = kubevirt.nodes!;

describe('KubeVirt', () => {
  it.each<RecordingMode>(['min', 'full', 'preset'])('sends the same requests as the classic UI (%s)', async mode => {
    const {body, lookups} = recording('kubevirt', mode);
    const user = userEvent.setup();
    const preset = mode === 'preset' ? 'my-preset' : undefined;
    const view = renderProvider('kubevirt', kubevirt, {os: 'ubuntu', preset, answers});
    if (preset) {
      expect(screen.getByLabelText('Kubeconfig')).toBeDisabled();
    } else {
      await fill(user, document.body, /Kubeconfig/, 'kubeconfig-x');
    }
    if (mode === 'full') {
      await choose(user, document.body, 'VPC', 'production');
    }
    if (mode !== 'min') {
      await waitFor(() => expect(view.nodeSpec()).toMatchObject({primaryDiskStorageClassName: 'production'}));
      await choose(user, document.body, /^Subnet/, 'production (cidr-1)');
    }
    await choose(user, document.body, /Operating System Image/, `22.04 - ${UBUNTU}`);
    await view.ready();

    expect(withoutEmpty({nodePortsAllowedIPRanges: {}, ...view.cloudSpec()})).toEqual(
      withoutEmpty(body.cluster?.spec?.cloud?.kubevirt),
    );
    expect(withoutEmpty(view.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.kubevirt));
    // The classic UI looks for subnets again when the storage class is known. Depending on the order, there is a lookup
    // before that.
    const sent = distinctLookups(view.lookups, 'kubevirt');
    expect(sent).toEqual(expect.arrayContaining(distinctLookups(lookups, 'kubevirt')));
    expect(new Set(sent.map(text => text.split(' ')[0]))).toEqual(
      new Set(distinctLookups(lookups, 'kubevirt').map(text => text.split(' ')[0])),
    );
    expect(view.quota()).toEqual({kubevirtNodeSize: {cpus: '2', memory: '4000', primaryDiskSize: '25'}});
  });

  it('sends an instance type instead of CPUs and memory', async () => {
    const user = userEvent.setup();
    const view = renderProvider('kubevirt', kubevirt, {os: 'ubuntu', preset: 'my-preset', answers});
    await user.click(screen.getByRole('button', {name: 'Instance Type'}));
    expect(screen.getByRole('combobox', {name: 'Preference'})).toBeDisabled();
    await choose(user, document.body, /^Instance Type/, 'gpu-8 (8 vCPU, 32 GB RAM, 2 GPUs)');
    await choose(user, document.body, 'Preference', 'sockets');

    await waitFor(() =>
      expect(view.quota()).toEqual({
        kubevirtNodeSize: {
          cpus: '8',
          memory: '32Gi',
          primaryDiskSize: '25',
          accelerators: {'nvidia.com/A100': '2', 'intel.com/qat': '1'},
        },
      }),
    );
    expect(view.nodeSpec()).toMatchObject({
      cpus: '',
      memory: '',
      instancetype: {kind: 'VirtualMachineClusterInstancetype', name: 'gpu-8'},
      preference: {kind: 'VirtualMachinePreference', name: 'sockets'},
    });

    await user.click(screen.getByRole('button', {name: 'View Details'}));
    expect(await screen.findByRole('dialog')).toHaveTextContent('nvidia.com/A100');
  });

  it('keeps what an existing machine has, and uses the credentials of the cluster', async () => {
    const view = renderProvider('kubevirt', kubevirt, {os: 'ubuntu', clusterId: 'c1', nodeSpec: existing, answers});
    await waitFor(() => expect(view.lookups).toHaveLength(5));
    const base = '/api/v2/projects/p1/clusters/c1/providers/kubevirt';
    expect(view.lookups).toEqual(
      expect.arrayContaining([
        [`${base}/subnets?storageClassName=retired`, {}],
        [`${base}/storageclasses`, {}],
        [`${base}/instancetypes`, {}],
        [`${base}/preferences`, {}],
        ['/api/v2/providers/kubevirt/dc/dc-kubevirt/images', {}],
      ]),
    );
    await waitFor(() => expect(screen.getByRole('combobox', {name: /Storage Class/})).toHaveValue('retired'));
    expect(view.nodeSpec()).toMatchObject(existing);
    expect(screen.getByLabelText(/Memory \(GiB\)/)).toHaveValue('4');
    expect(view.quota()).toEqual({kubevirtNodeSize: {cpus: '4', memory: '4Gi', primaryDiskSize: '20Gi'}});

    act(() => view.form().setValue('nodes.os', 'flatcar'));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({primaryDiskOSImage: ''}));
  });

  it('finds the kind of an instance type that has none', async () => {
    const nodeSpec = {...existing, cpus: '', memory: '', instancetype: {name: 'gpu-8'}};
    const view = renderProvider('kubevirt', kubevirt, {os: 'ubuntu', clusterId: 'c1', nodeSpec, answers});
    await waitFor(() =>
      expect(view.nodeSpec()).toMatchObject({
        instancetype: {kind: 'VirtualMachineClusterInstancetype', name: 'gpu-8'},
      }),
    );
  });

  it('starts with the defaults of the datacenter', async () => {
    const datacenter = {kubevirt: {nodeDefaults: {cpus: '3', memory: '6Gi', primaryDiskSize: '40Gi'}}};
    const view = renderProvider('kubevirt', kubevirt, {preset: 'my-preset', datacenter, answers} as never);
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({cpus: '3', memory: '6Gi', primaryDiskSize: '40Gi'}));
  });

  it('offers the profiles for the version of the image', async () => {
    let version: string | undefined;
    const withVersion = {
      ...kubevirt,
      nodes: {
        ...type,
        useQuotaPayload: (values: object) => {
          version = type.useImageVersion!(values);
          return undefined;
        },
      },
    };
    const nodeSpec = {...existing, primaryDiskOSImage: UBUNTU};
    renderProvider('kubevirt', withVersion, {os: 'ubuntu', clusterId: 'c1', nodeSpec, answers});
    await waitFor(() => expect(version).toBe('22.04'));
  });

  it('adds node affinity and topology spread constraints', async () => {
    const user = userEvent.setup();
    const view = renderProvider('kubevirt', kubevirt, {os: 'ubuntu', preset: 'my-preset', answers});
    await choose(user, document.body, 'Node Affinity Preset Type', 'hard');
    await fill(user, document.body, /Node Affinity Preset Key/, 'zone');
    await user.click(screen.getByRole('button', {name: 'Add Constraint'}));
    await fill(user, document.body, /Topology Key/, 'kubernetes.io/hostname');
    await choose(user, document.body, /When Unsatisfiable/, 'DoNotSchedule');
    expect(view.nodeSpec()).toMatchObject({
      nodeAffinityPreset: {Type: 'hard', Key: 'zone', Values: []},
      topologySpreadConstraints: [
        {maxSkew: 1, topologyKey: 'kubernetes.io/hostname', whenUnsatisfiable: 'DoNotSchedule'},
      ],
    });
  });

  it('checks the machines', () => {
    const valid = defaults({...existing, memory: '4000M', primaryDiskSize: '25G'});
    const constraint = {maxSkew: 1, topologyKey: 'zone', whenUnsatisfiable: 'DoNotSchedule'};
    const errors = (changes: object): string[] =>
      schema.safeParse({...valid, ...changes}).error?.issues.map(({path}) => path.join('.')) ?? [];
    expect(errors({})).toEqual([]);
    expect(errors({cpus: null, memory: 999, diskSize: 9})).toEqual(['cpus', 'memory', 'diskSize']);
    expect(errors({mode: 'instancetype', cpus: null})).toEqual(['instancetype']);
    expect(errors({subnet: '', subnetRequired: true})).toEqual(['subnet']);
    expect(errors({affinityType: 'hard', affinityValues: ['Not valid']})).toEqual(['affinityKey', 'affinityValues']);
    expect(errors({constraints: [constraint, constraint]})).toEqual(['constraints.1.topologyKey']);
  });

  it('reads quantities', () => {
    expect(parseQuantity('4Gi', 'M')).toEqual({amount: 4, unit: 'Gi'});
    expect(parseQuantity('4000', 'M')).toEqual({amount: 4000, unit: 'M'});
    expect(parseQuantity(undefined, 'M')).toEqual({unit: 'M'});
    expect(toGigabytes('512Mi')).toBe(0.5);
    expect(toGigabytes('8G')).toBeUndefined();
  });

  it('summarizes the settings', () => {
    expect(kubevirt.cluster.summary!({vpcName: 'production'})).toEqual([['VPC', 'production']]);
    const spec = toSpec({...defaults(existing), mode: 'instancetype', instancetype: 'VirtualMachineInstancetype/std'});
    expect(type.summary(spec)).toContainEqual(['Instance Type', 'std (kubermatic)']);
  });
});
