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
import {useClusterHealth} from '@/data/clusters';
import {isHealthy} from '@/lib/clusters';

export const OPA_NOT_READY = 'The cluster and its OPA Gatekeeper must be running.';

export function useOpaReady(projectId: string, cluster: Cluster): boolean {
  const health = useClusterHealth(projectId, cluster.id!);
  return (
    !cluster.deletionTimestamp &&
    isHealthy(cluster, health) &&
    health?.gatekeeperAudit === 'HealthStatusUp' &&
    health.gatekeeperController === 'HealthStatusUp'
  );
}
