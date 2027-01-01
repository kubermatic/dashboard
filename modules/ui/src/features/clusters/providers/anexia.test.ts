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
import {describe, expect, it} from 'vitest';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {anexia} from './anexia';

const TOKEN = {token: 'a'.repeat(64)};
const DATACENTER = {anexia: {locationID: 'loc-1'}};
const ANSWERS = {
  vlans: [{id: 'id2'}, {id: 'id1'}],
  templates: [
    {id: 'id1', name: 'production'},
    {id: 'id2', name: 'testing'},
  ],
  'disk-types': [{id: 'id1'}],
};

describe('Anexia', () => {
  it.each<[RecordingMode, object, object]>([
    ['min', TOKEN, {template: 'production', vlanID: 'id1'}],
    ['full', TOKEN, {template: 'production', vlanID: 'id1', disks: [{size: 20, performanceType: 'id1'}]}],
    ['preset', {}, {template: 'production', vlanID: 'id1'}],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('anexia', mode).body;
    const cloud = anexia.cluster.toSpec({...anexia.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.anexia));
    expect(withoutEmpty(anexia.nodes!.toSpec({...anexia.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.anexia),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: TOKEN}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('anexia', mode);
    const form = renderProvider('anexia', anexia, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.anexia));
    await waitFor(() => expect(distinctLookups(form.lookups, 'anexia')).toEqual(distinctLookups(lookups, 'anexia')));
  });

  it('sends the ID of a template in its own field, and several disks', async () => {
    const user = userEvent.setup();
    const form = renderProvider('anexia', anexia, {
      clusterId: 'c1',
      nodeSpec: {cpus: 2, memory: 4096, templateID: 'id2', vlanID: 'id1', disks: [{size: 30}]},
      datacenter: DATACENTER,
      answers: ANSWERS,
    });
    await waitFor(() => expect(form.lookups).toHaveLength(3));
    expect(form.lookups).toContainEqual([
      '/api/v2/projects/p1/clusters/c1/providers/anexia/templates',
      {location: 'loc-1'},
    ]);
    await user.click(screen.getByRole('button', {name: 'Add Disk'}));
    expect(form.nodeSpec()).toEqual({
      cpus: 2,
      memory: 4096,
      template: '',
      templateID: 'id2',
      vlanID: 'id1',
      disks: [
        {size: 30, performanceType: ''},
        {size: 20, performanceType: ''},
      ],
    });
    await user.click(screen.getByRole('button', {name: 'Delete Disk 1'}));
    expect(form.quota()).toMatchObject({anexiaNodeSpec: {cpus: 2, disks: [{size: 20}]}});
  });
});
