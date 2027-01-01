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

import type {Cluster} from '@/api/generated';
import type {JsonBodyType} from 'msw';
import {answer} from '@/test/requests';

export const CLUSTER: Cluster = {
  id: 'c1',
  name: 'web',
  spec: {cloud: {dc: 'fra', hetzner: {}}, opaIntegration: {enabled: true}},
};

/** Where the parts of the cluster are. */
export const API = '/api/v2/projects/p1/clusters/c1';

/** A cluster that runs, with the given answers below `API`. */
export function clusterAnswers(answers: Record<string, JsonBodyType>): void {
  const up = 'HealthStatusUp';
  answer({
    [`${API}/health`]: {
      apiserver: up,
      controller: up,
      etcd: up,
      scheduler: up,
      cloudProviderInfrastructure: up,
      userClusterControllerManager: up,
      machineController: up,
      gatekeeperAudit: up,
      gatekeeperController: up,
    },
    ...Object.fromEntries(Object.entries(answers).map(([path, body]) => [API + path, body])),
  });
}
