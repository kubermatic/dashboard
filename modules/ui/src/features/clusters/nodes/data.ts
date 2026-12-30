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

import type {StatusBadgeProps} from '@kubermatic/ui-kit';
import {useQuery, type QueryKey, type UseQueryResult} from '@tanstack/react-query';
import {
  getMachineDeployment,
  listMachineDeploymentMetrics,
  listMachineDeploymentNodes,
  listMachineDeploymentNodesEvents,
  listMachineDeployments,
  listNodesForCluster,
  type Event,
  type Node,
  type NodeDeployment,
  type NodeMetric,
} from '@/api/generated';
import {POLL} from '@/api/query';

export interface Status {
  tone: NonNullable<StatusBadgeProps['tone']>;
  text: string;
}

export function deploymentStatus({deletionTimestamp, spec, status}: NodeDeployment): Status {
  const {availableReplicas = 0, updatedReplicas = 0} = status ?? {};
  const desired = spec?.replicas ?? 0;
  if (deletionTimestamp) {
    return {tone: 'error', text: 'Deleting'};
  }
  if (availableReplicas === desired && availableReplicas === updatedReplicas) {
    return {tone: 'success', text: 'Running'};
  }
  return {tone: 'pending', text: updatedReplicas !== desired ? 'Updating' : 'Provisioning'};
}

/** "2 / 3", with an explanation when there are more machines than wanted. */
export function replicasOf({spec, status}: NodeDeployment): {text: string; note?: string} {
  const available = status?.availableReplicas ?? 0;
  const desired = spec?.replicas ?? 0;
  return {
    text: `${available} / ${desired}`,
    note:
      available > desired
        ? 'Number of available machines may be higher than number of desired machines from the template if deployment is updating.'
        : undefined,
  };
}

/** The list, and with an ID one machine deployment. */
export const deploymentsKey = (projectId: string, clusterId: string): QueryKey => [
  'machine-deployments',
  projectId,
  clusterId,
];

interface Options {
  path: {project_id: string; cluster_id: string; machinedeployment_id: string};
  signal: AbortSignal;
  throwOnError: true;
}

function useMachines<T>(
  key: QueryKey,
  ids: [projectId: string, clusterId: string, deploymentId?: string],
  load: (options: Options) => Promise<{data: unknown}>,
  {enabled = true, silent = false} = {},
): UseQueryResult<T> {
  const [project_id, cluster_id, machinedeployment_id = ''] = ids;
  return useQuery({
    queryKey: key,
    queryFn: async ({signal}) =>
      (await load({path: {project_id, cluster_id, machinedeployment_id}, signal, throwOnError: true})).data as T,
    refetchInterval: POLL.normal,
    enabled,
    meta: {silent},
  });
}

export const useDeployments = (
  projectId: string,
  clusterId: string,
  enabled: boolean,
): UseQueryResult<NodeDeployment[]> =>
  useMachines(deploymentsKey(projectId, clusterId), [projectId, clusterId], listMachineDeployments, {
    enabled,
    // The cluster page reads the same list for its status.
    silent: true,
  });

export const useDeployment = (...ids: [string, string, string]): UseQueryResult<NodeDeployment> =>
  useMachines(['machine-deployment', ...ids], ids, getMachineDeployment);

export const useDeploymentNodes = (...ids: [string, string, string]): UseQueryResult<Node[]> =>
  useMachines(['machine-deployment-nodes', ...ids], ids, options =>
    listMachineDeploymentNodes({query: {hideInitialConditions: true}, ...options}),
  );

export const useDeploymentEvents = (...ids: [string, string, string]): UseQueryResult<Event[]> =>
  useMachines(['machine-deployment-events', ...ids], ids, listMachineDeploymentNodesEvents, {silent: true});

export const useDeploymentMetrics = (...ids: [string, string, string]): UseQueryResult<NodeMetric[]> =>
  useMachines(['machine-deployment-metrics', ...ids], ids, listMachineDeploymentMetrics, {silent: true});

/** All nodes. Uses the same query as the metrics of the cluster. */
export const useClusterNodes = (projectId: string, clusterId: string, enabled: boolean): UseQueryResult<Node[]> =>
  useMachines(
    ['cluster-nodes', projectId, clusterId],
    [projectId, clusterId],
    ({path: {project_id, cluster_id}, ...options}) =>
      listNodesForCluster({path: {project_id, cluster_id}, query: {hideInitialConditions: true}, ...options}),
    {enabled, silent: true},
  );
