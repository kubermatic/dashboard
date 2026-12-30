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

import {act, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {vsphere} from './vsphere';

const answers = {
  networks: [{name: 'net-1', absolutePath: '/dc/network/net-1', relativePath: 'net-1', type: 'Network'}],
  folders: [{path: '/dc/vm/kkp'}],
  datastores: {datastores: ['ds-1']},
  tagcategories: [
    {id: 'id1', name: 'Environment'},
    {id: 'id2', name: 'Team'},
  ],
  tags: [{name: 'blue'}, {name: 'green'}],
  vmgroups: [{name: 'group-1'}],
};
const datacenter = {vsphere: {templates: {ubuntu: 'ubuntu-22.04', flatcar: 'flatcar-1'}}};
const min = {username: 'username-x', password: 'password-x'};
const pathsOf = (lookups: [string, unknown][]) => [...new Set(lookups.map(([path]) => path))].toSorted();

describe('vSphere', () => {
  it.each<[RecordingMode, object]>([
    ['min', min],
    ['preset', {}],
  ])('sends the same requests as the classic UI (%s)', async (mode, cloud) => {
    const {body, lookups} = recording('vsphere', mode);
    const preset = mode === 'preset' ? 'my-preset' : undefined;
    const view = renderProvider('vsphere', vsphere, {cloud, os: 'ubuntu', datacenter, preset, answers});
    await view.ready();

    expect(withoutEmpty(view.cloudSpec())).toEqual(withoutEmpty(body.cluster?.spec?.cloud?.vsphere));
    expect(withoutEmpty(view.nodeSpec())).toEqual(body.nodeDeployment?.spec?.template.cloud.vsphere);
    expect(view.quota()).toEqual({
      vSphereNodeSpec: {template: 'ubuntu-22.04', cpus: 2, memory: 4096, diskSizeGB: 10},
    });
    await waitFor(() => expect(distinctLookups(view.lookups, 'vsphere')).toEqual(distinctLookups(lookups, 'vsphere')));
  });

  // The recorder cannot fill in tags, so this follows the code of the classic UI.
  it('sends all settings, and gives the tags of the cluster to its machines', async () => {
    const user = userEvent.setup();
    const view = renderProvider('vsphere', vsphere, {cloud: min, os: 'ubuntu', datacenter, answers});
    const page = document.body;
    await choose(user, page, 'Networks', 'net-1');
    await user.keyboard('{Escape}');
    await choose(user, page, 'Folder', '/dc/vm/kkp');
    expect(screen.getByLabelText('Base Folder Path')).toBeDisabled();
    // Other names than the suggested ones are possible.
    await user.type(screen.getByRole('combobox', {name: 'Datastore'}), 'ds-2');
    expect(screen.getByLabelText('Datastore Cluster')).toBeDisabled();
    await fill(user, page, 'Resource Pool', 'pool-1');
    await choose(user, page, 'Tag Category', 'Team');
    await fill(user, page, /^Tags/, 'red,yellow');
    await choose(user, page, 'VM Group', 'group-1');
    await user.click(screen.getByRole('checkbox', {name: 'VM Anti Affinity'}));
    await user.click(screen.getByRole('button', {name: 'Add Tag'}));
    await choose(user, page, /^Category/, 'Environment');
    await choose(user, page, /^Tag(?! Category|s)/, 'blue');

    expect(withoutEmpty(view.cloudSpec())).toEqual({
      ...min,
      networks: ['/dc/network/net-1'],
      folder: '/dc/vm/kkp',
      datastore: 'ds-2',
      resourcePool: 'pool-1',
      tags: {categoryID: 'id2', tags: ['red', 'yellow']},
    });
    const machines = {
      template: 'ubuntu-22.04',
      cpus: 2,
      memory: 4096,
      diskSizeGB: 10,
      vmGroup: 'group-1',
      vmAntiAffinity: true,
    };
    expect(view.nodeSpec()).toEqual({
      ...machines,
      tags: [
        {categoryID: 'id2', name: 'red'},
        {categoryID: 'id2', name: 'yellow'},
        {categoryID: 'id1', name: 'blue'},
      ],
    });
    expect(pathsOf(view.lookups)).toContain('/api/v2/projects/p1/providers/vsphere/tagcategories/id1/tags');

    act(() => view.form().setValue('nodes.cloud.removedTags' as 'nodes.cloud', ['red']));
    expect(view.nodeSpec()).toMatchObject({tags: [{name: 'yellow'}, {name: 'blue'}]});
  });

  it('loads options with the dedicated credentials', async () => {
    const infra = {dedicated: true, infraUsername: 'infra', infraPassword: 'secret'};
    const view = renderProvider('vsphere', vsphere, {cloud: {...min, ...infra}, os: 'ubuntu', datacenter, answers});
    await waitFor(() => expect(view.lookups.length).toBeGreaterThan(4));
    expect(view.lookups.every(([, {username, password}]) => username === 'infra' && password === 'secret')).toBe(true);
    expect(view.cloudSpec()).toMatchObject({
      ...min,
      infraManagementUser: {username: 'infra', password: 'secret'},
    });
  });

  it('checks the settings of the cluster', () => {
    const {schema, presetSchema, defaults} = vsphere.cluster;
    const invalid = (values: object, from = schema) =>
      from.safeParse({...defaults, ...values}).error?.issues.map(({path}) => path[0]) ?? [];
    expect(invalid({})).toEqual(['username', 'password']);
    expect(invalid({...min, dedicated: true})).toEqual(['infraUsername', 'infraPassword']);
    expect(invalid({...min, tagCategory: 'id1'})).toEqual(['tags']);
    expect(invalid({...min, tagCategory: 'id1', tags: ['Not valid']})).toEqual(['tags']);
    expect(invalid({...min, tagCategory: 'id1', tags: ['valid']})).toEqual([]);
    expect(invalid({}, presetSchema)).toEqual([]);
    expect(invalid({tagCategory: 'id1'}, presetSchema)).toEqual(['tags']);
  });

  it('edits existing machines without the credentials of the cluster', async () => {
    const user = userEvent.setup();
    const nodeSpec = {
      template: 'custom',
      cpus: 4,
      memory: 8192,
      diskSizeGB: 20,
      vmAntiAffinity: true,
      tags: [{categoryID: 'id1', name: 'blue'}],
    };
    const view = renderProvider('vsphere', vsphere, {
      cloud: {tagCategory: 'id2', tags: ['red']},
      os: 'ubuntu',
      datacenter,
      clusterId: 'c1',
      nodeSpec,
      answers,
    });
    await waitFor(() => expect(view.lookups).toHaveLength(3));
    expect(pathsOf(view.lookups)).toEqual([
      '/api/v2/projects/p1/clusters/c1/providers/vsphere/tagcategories',
      '/api/v2/projects/p1/clusters/c1/providers/vsphere/tagcategories/id1/tags',
      '/api/v2/projects/p1/clusters/c1/providers/vsphere/vmgroups',
    ]);
    expect(view.nodeSpec()).toEqual(nodeSpec);

    await user.click(screen.getByRole('button', {name: 'Add Tag'}));
    const tag = {categoryID: 'id1', name: 'blue'};
    const {schema} = vsphere.nodes!;
    const values = view.form().getValues('nodes.cloud');
    expect(schema.safeParse({...values, tags: [tag, tag]}).error?.issues[0]).toMatchObject({
      path: ['tags', 1, 'name'],
      message: 'Tag is not unique.',
    });
    const buttons = within(screen.getByRole('group', {name: /Provider Tags/})).getAllByRole('button', {
      name: 'Delete tag',
    });
    await user.click(buttons[0]!);
    expect(view.nodeSpec()).toMatchObject({tags: [{categoryID: '', name: ''}]});
  });

  it('does not give the tags of an existing cluster to new machines', async () => {
    const view = renderProvider('vsphere', vsphere, {
      cloud: {tagCategory: 'id2', tags: ['red']},
      os: 'ubuntu',
      datacenter,
      clusterId: 'c1',
      answers,
    });
    await view.ready();
    expect(view.nodeSpec()).toMatchObject({template: 'ubuntu-22.04', tags: []});
  });
});
