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
import {nutanix} from './nutanix';

const answers = {
  clusters: [{name: 'production'}],
  projects: [{name: 'production'}],
  subnets: [
    {name: 'production', type: 'VLAN'},
    {name: 'staging', type: 'VLAN'},
  ],
  categories: [{name: 'AppType'}, {name: 'Environment'}],
  values: [{value: 'Default'}, {value: 'Web'}],
};
const datacenter = {nutanix: {images: {ubuntu: 'ubuntu-22.04', flatcar: 'flatcar-1'}}};

const min = {
  username: 'username-x',
  password: 'password-x',
  csiUsername: 'prismelementusername-x',
  csiPassword: 'prismelementpassword-x',
  csiEndpoint: 'https://e.example.com',
  clusterName: 'production',
};
const full = {
  ...min,
  proxyURL: 'https://e.example.com',
  csiPort: 2,
  projectName: 'production',
  storageContainer: 'storagecontainer-x',
  fstype: 'xfs',
};

describe('Nutanix', () => {
  it.each<[RecordingMode, object]>([
    ['min', min],
    ['full', full],
    ['preset', {}],
  ])('sends the same requests as the classic UI (%s)', async (mode, cloud) => {
    const {body, lookups} = recording('nutanix', mode);
    const preset = mode === 'preset' ? 'my-preset' : undefined;
    const view = renderProvider('nutanix', nutanix, {cloud, os: 'ubuntu', datacenter, preset, answers});
    await view.ready();
    const nodes = body.nodeDeployment?.spec?.template.cloud.nutanix;

    expect(withoutEmpty(view.cloudSpec())).toEqual(withoutEmpty(body.cluster?.spec?.cloud?.nutanix));
    expect(view.nodeSpec()).toEqual(nodes);
    expect(view.quota()).toEqual({nutanixNodeSpec: nodes});
    await waitFor(() => expect(distinctLookups(view.lookups, 'nutanix')).toEqual(distinctLookups(lookups, 'nutanix')));
  });

  it('requires credentials, the cluster and the CSI settings', () => {
    const {schema, defaults} = nutanix.cluster;
    const fields = schema.safeParse(defaults).error?.issues.map(({path}) => path[0]);
    expect(fields).toEqual(['username', 'password', 'clusterName', 'csiUsername', 'csiPassword', 'csiEndpoint']);
    expect(schema.safeParse({...defaults, ...full}).success).toBe(true);
    expect(schema.safeParse({...defaults, ...full, csiPort: 65536}).success).toBe(false);
  });

  it('edits categories and the image of existing machines', async () => {
    const user = userEvent.setup();
    const nodeSpec = {
      imageName: 'custom',
      subnetName: 'staging',
      cpus: 4,
      cpuCores: 2,
      cpuPassthrough: true,
      memoryMB: 4096,
      diskSize: 50,
      categories: {AppType: 'Web'},
    };
    const view = renderProvider('nutanix', nutanix, {os: 'ubuntu', datacenter, clusterId: 'c1', nodeSpec, answers});
    await waitFor(() => expect(view.lookups).toHaveLength(3));
    expect(view.lookups.map(([path]) => path).toSorted()).toEqual([
      '/api/v2/projects/p1/clusters/c1/providers/nutanix/categories',
      '/api/v2/projects/p1/clusters/c1/providers/nutanix/categories/AppType/values',
      '/api/v2/projects/p1/clusters/c1/providers/nutanix/subnets',
    ]);
    expect(view.nodeSpec()).toEqual(nodeSpec);

    // Another category needs another value.
    await choose(user, document.body, /Category/, 'Environment');
    expect(view.nodeSpec()).toMatchObject({categories: {Environment: ''}});
    await choose(user, document.body, /Value/, 'Default');
    expect(view.nodeSpec()).toMatchObject({categories: {Environment: 'Default'}});
    await user.click(screen.getByRole('button', {name: 'Delete category'}));
    expect(view.nodeSpec()).not.toHaveProperty('categories');

    act(() => view.form().setValue('nodes.os', 'flatcar'));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({imageName: 'flatcar-1'}));
    act(() => view.form().setValue('nodes.os', 'ubuntu'));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({imageName: 'custom'}));
  });

  it('does not overwrite the name of an image that the user entered', async () => {
    const user = userEvent.setup();
    const view = renderProvider('nutanix', nutanix, {cloud: min, os: 'ubuntu', datacenter, answers});
    await view.ready();
    await fill(user, document.body, /Image Name/, 'my-image');
    expect(view.nodeSpec()).toMatchObject({imageName: 'my-image'});
  });
});
