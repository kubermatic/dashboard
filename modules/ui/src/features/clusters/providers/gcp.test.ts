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
import {encodeBase64} from '@/lib/base64';
import {choose} from '@/test/forms';
import {describe, expect, it} from 'vitest';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {gcp} from './gcp';

const ACCOUNT = {serviceAccount: 'eyJwcm9qZWN0X2lkIjoieCJ9'};
const NODE = {zone: 'production', diskType: 'production', machineType: 'e2-standard-2'};
const DATACENTER = {gcp: {region: 'europe-west3'}};
const ANSWERS = {
  zones: [{name: 'z'}, {name: 'production'}],
  networks: [{name: 'production', path: 'path-1'}],
  subnetworks: [
    {name: 'production', path: 'path-1', ipFamily: 'IPv4'},
    {name: 'dual', path: 'path-2', ipFamily: 'IPv4+IPv6'},
  ],
  disktypes: [{name: 'production', description: 'Fast'}],
  sizes: [
    {name: 'e2-standard-4', vcpus: 4, memory: 16384},
    {name: 'e2-standard-2', vcpus: 2, memory: 8192},
  ],
};

describe('Google Cloud', () => {
  it.each<[RecordingMode, object, object]>([
    ['min', ACCOUNT, NODE],
    ['full', {...ACCOUNT, network: 'path-1', subnetwork: 'path-1'}, NODE],
    ['preset', {}, NODE],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('gcp', mode).body;
    const cloud = gcp.cluster.toSpec({...gcp.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.gcp));
    expect(withoutEmpty(gcp.nodes!.toSpec({...gcp.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.gcp),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: ACCOUNT}],
    ['full', {cloud: {...ACCOUNT, network: 'path-1', subnetwork: 'path-1'}}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('gcp', mode);
    const form = renderProvider('gcp', gcp, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.gcp));
    await waitFor(() => expect(distinctLookups(form.lookups, 'gcp')).toEqual(distinctLookups(lookups, 'gcp')));
  });

  it('encodes the service account', () => {
    const serviceAccount = '{"project_id": "x"}';
    expect(gcp.cluster.toSpec({serviceAccount, network: '', subnetwork: 'old'})).toEqual({
      serviceAccount: encodeBase64(serviceAccount),
      network: '',
      subnetwork: '',
    });
  });

  it('needs a network for dual stack, also with a preset', async () => {
    const user = userEvent.setup();
    const form = renderProvider('gcp', gcp, {
      preset: 'my-preset',
      dualStack: true,
      datacenter: DATACENTER,
      answers: ANSWERS,
    });
    const values = {serviceAccount: '', network: '', subnetwork: ''};
    expect(gcp.cluster.validate!(values, {dualStack: true})).toEqual({network: 'Required', subnetwork: 'Required'});
    expect(gcp.cluster.validate!(values, {dualStack: false})).toEqual({});

    await choose(user, document.body, /^Network/, 'production');
    await user.click(await screen.findByRole('combobox', {name: /^Subnetwork/}));
    expect(await screen.findByRole('option', {name: 'dual'})).toBeVisible();
    expect(screen.queryByRole('option', {name: 'production'})).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', {name: 'dual'}));
    expect(form.cloudSpec()).toMatchObject({network: 'path-1', subnetwork: 'path-2'});
    expect(form.lookups).toContainEqual([
      '/api/v2/projects/p1/providers/gcp/dc-gcp/subnetworks',
      {credential: 'my-preset', network: 'path-1'},
    ]);
  });

  it('keeps the settings of existing machines', async () => {
    const nodeSpec = {
      ...NODE,
      zone: 'z',
      machineType: 'e2-standard-4',
      diskSize: 30,
      preemptible: true,
      labels: {team: 'shop'},
      tags: ['web'],
    };
    const form = renderProvider('gcp', gcp, {clusterId: 'c1', nodeSpec, answers: ANSWERS});
    await waitFor(() => expect(form.quota()).toEqual({diskSizeGB: 30, gcpSize: ANSWERS.sizes[0]}));
    await waitFor(() => expect(form.lookups).toHaveLength(3));
    expect(form.nodeSpec()).toEqual(nodeSpec);
    const url = '/api/v2/projects/p1/clusters/c1/providers/gcp';
    expect(form.lookups).toEqual(
      expect.arrayContaining([
        [`${url}/zones`, {}],
        [`${url}/disktypes`, {zone: 'z'}],
        [`${url}/sizes`, {zone: 'z'}],
      ]),
    );
  });
});
