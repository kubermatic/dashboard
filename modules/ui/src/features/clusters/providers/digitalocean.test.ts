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
import {digitalocean} from './digitalocean';

const TOKEN = {token: 'a'.repeat(64)};
const DATACENTER = {digitalocean: {region: 'fra1'}};
const ANSWERS = {
  sizes: {
    optimized: [{slug: 'c-2', memory: 4096, vcpus: 2, price_monthly: 40}],
    standard: [
      {slug: 'slug-1', memory: 1024, vcpus: 1, price_monthly: 5},
      {slug: 'slug-2', memory: 2048, vcpus: 1, price_monthly: 10},
    ],
  },
};

describe('DigitalOcean', () => {
  it.each<[RecordingMode, object, object]>([
    ['min', TOKEN, {size: 'slug-1'}],
    ['full', TOKEN, {size: 'slug-1'}],
    ['preset', {}, {size: 'slug-1'}],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('digitalocean', mode).body;
    const cloud = digitalocean.cluster.toSpec({...digitalocean.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.digitalocean));
    expect(withoutEmpty(digitalocean.nodes!.toSpec({...digitalocean.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.digitalocean),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: TOKEN}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('digitalocean', mode);
    const form = renderProvider('digitalocean', digitalocean, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.digitalocean));
    await waitFor(() =>
      expect(distinctLookups(form.lookups, 'digitalocean')).toEqual(distinctLookups(lookups, 'digitalocean')),
    );
  });

  it('keeps the settings of existing machines', async () => {
    const nodeSpec = {size: 'c-2', backups: true, monitoring: true, tags: ['shop']};
    const form = renderProvider('digitalocean', digitalocean, {clusterId: 'c1', nodeSpec, answers: ANSWERS});
    await waitFor(() => expect(form.quota()).toEqual({doSize: ANSWERS.sizes.optimized[0]}));
    expect(form.nodeSpec()).toEqual(nodeSpec);
    expect(form.lookups).toEqual([['/api/v2/projects/p1/clusters/c1/providers/digitalocean/sizes', {}]]);
  });
});
