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

import type {GlobalSettings, NodeDeployment} from '@/api/generated';

export const SETTINGS: GlobalSettings = {
  defaultNodeCount: 2,
  annotations: {hiddenAnnotations: ['kubermatic.io/hidden'], protectedAnnotations: ['kubermatic.io/protected']},
};

/** The machines of the recorded requests. */
export const deploymentOf = (provider: string, cloud: object): NodeDeployment => ({
  id: 'pool-1',
  name: 'pool-1',
  creationTimestamp: '2026-01-05T10:00:00Z',
  annotations: {
    'k8c.io/operating-system-profile': 'osp-ubuntu',
    'kubermatic.io/hidden': 'h',
    'kubermatic.io/protected': 'p',
    old: 'x',
  },
  labels: {app: 'shop'},
  spec: {
    replicas: 3,
    paused: false,
    dynamicConfig: false,
    minReplicas: 1,
    maxReplicas: 5,
    template: {
      annotations: {note: 'a', gone: 'b'},
      labels: {tier: 'web', drop: 'c'},
      taints: [{key: 'k1', value: 'v1', effect: 'NoSchedule'}],
      cloud: {[provider]: cloud},
      operatingSystem: {ubuntu: {distUpgradeOnBoot: true}},
      versions: {kubelet: '1.32.8'},
    },
  },
  status: {replicas: 3, updatedReplicas: 3, readyReplicas: 3, availableReplicas: 3},
});
