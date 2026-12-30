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

import {waitFor} from '@testing-library/react';
import {describe, expect, it} from 'vitest';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {alibaba} from './alibaba';

const DATACENTER = {alibaba: {region: 'eu-central-1'}};
const ANSWERS = {
  instancetypes: [
    {id: 'id2', cpuCoreCount: 1, memorySize: 4},
    {id: 'id1', cpuCoreCount: 1, memorySize: 2},
    {id: 'a', cpuCoreCount: 8, memorySize: 1, gpuCoreCount: 1},
  ],
  zones: [{id: 'id2'}, {id: 'id1'}],
  vswitches: [{id: 'id2'}, {id: 'id1'}],
};

describe('Alibaba', () => {
  it.each<[RecordingMode, object, object]>([
    [
      'min',
      {accessKeyID: 'accesskeyid-x', accessKeySecret: 'secretaccesskey-x'},
      {instanceType: 'id1', zoneID: 'id1', vSwitchID: 'id1'},
    ],
    [
      'full',
      {accessKeyID: 'accesskeyid-x', accessKeySecret: 'secretaccesskey-x'},
      {instanceType: 'id1', zoneID: 'id1', vSwitchID: 'id1'},
    ],
    ['preset', {}, {instanceType: 'id1', zoneID: 'id1', vSwitchID: 'id1'}],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('alibaba', mode).body;
    const cloud = alibaba.cluster.toSpec({...alibaba.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.alibaba));
    expect(withoutEmpty(alibaba.nodes!.toSpec({...alibaba.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.alibaba),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: {accessKeyID: 'accesskeyid-x', accessKeySecret: 'secretaccesskey-x'}}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('alibaba', mode);
    const form = renderProvider('alibaba', alibaba, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.alibaba));
    await waitFor(() => expect(distinctLookups(form.lookups, 'alibaba')).toEqual(distinctLookups(lookups, 'alibaba')));
  });

  it('keeps the settings of existing machines', async () => {
    const nodeSpec = {
      instanceType: 'gone',
      diskSize: '50',
      diskType: 'cloud_ssd',
      internetMaxBandwidthOut: '20',
      vSwitchID: 'other',
      zoneID: 'id2',
      labels: {team: 'shop'},
    };
    const form = renderProvider('alibaba', alibaba, {
      clusterId: 'c1',
      nodeSpec,
      datacenter: DATACENTER,
      answers: ANSWERS,
    });
    await waitFor(() => expect(form.lookups).toHaveLength(3));
    await form.ready();
    expect(form.nodeSpec()).toEqual(nodeSpec);
    const url = '/api/v2/projects/p1/clusters/c1/providers/alibaba';
    const headers = {region: 'eu-central-1'};
    expect(form.lookups).toEqual(
      expect.arrayContaining([
        [`${url}/instancetypes`, headers],
        [`${url}/zones`, headers],
        [`${url}/vswitches`, headers],
      ]),
    );
  });

  it('calculates the quota with the selected type', async () => {
    const form = renderProvider('alibaba', alibaba, {preset: 'x', datacenter: DATACENTER, answers: ANSWERS});
    await waitFor(() => expect(form.quota()).toEqual({diskSizeGB: 40, alibabaInstanceType: ANSWERS.instancetypes[1]}));
  });
});
