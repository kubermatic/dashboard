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

import {describe, expect, it} from 'vitest';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {hetzner} from './hetzner';

const token = 'a'.repeat(64);

describe('Hetzner', () => {
  it.each<[RecordingMode, object]>([
    ['min', {token, network: ''}],
    ['full', {token, network: 'network-x'}],
    ['preset', {token: '', network: ''}],
  ])('sends the same request as the classic UI (%s)', (mode, values) => {
    const {cluster, nodeDeployment} = recording('hetzner', mode).body;
    const cloud = hetzner.cluster.toSpec(values) as object;
    expect(withoutEmpty({nodePortsAllowedIPRanges: {}, ...cloud})).toEqual(withoutEmpty(cluster?.spec?.cloud?.hetzner));
    expect(withoutEmpty(hetzner.nodes!.toSpec({type: 'production'}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.hetzner),
    );
  });

  it('checks the token', () => {
    expect(hetzner.cluster.schema.safeParse({token: 'short', network: ''}).success).toBe(false);
  });
});
