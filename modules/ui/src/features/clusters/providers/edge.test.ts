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

import {expect, it} from 'vitest';
import {recording, withoutEmpty} from '@/test/recordings';
import {edge} from './edge';

it('sends the same request for Edge as the classic UI', () => {
  const {cluster, nodeDeployment} = recording('edge', 'min').body;
  expect(withoutEmpty(edge.cluster.toSpec({}))).toEqual(withoutEmpty(cluster?.spec?.cloud?.edge));
  expect(edge.nodes!.toSpec({}, {})).toEqual(nodeDeployment?.spec?.template.cloud.edge);
});
