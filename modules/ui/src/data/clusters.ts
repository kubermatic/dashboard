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

import {useQueries, useQuery, type UseQueryResult} from '@tanstack/react-query';
import {
  getClusterHealthV2,
  getClusterV2,
  listClustersV2,
  listExternalClusters,
  listMachineDeployments,
  type Cluster,
  type ClusterHealth,
  type ExternalCluster,
  type MachineDeploymentStatus,
  type NodeDeployment,
  type ProjectClusterList,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {isHealthy} from '@/lib/clusters';

export function useClusters(projectId: string): UseQueryResult<ProjectClusterList> {
  return useQuery({
    queryKey: ['clusters', projectId],
    queryFn: async ({signal}) =>
      (await listClustersV2({path: {project_id: projectId}, signal, throwOnError: true})).data as ProjectClusterList,
    refetchInterval: POLL.normal,
  });
}

export function useExternalClusters(projectId: string, enabled: boolean): UseQueryResult<ExternalCluster[]> {
  return useQuery({
    queryKey: ['external-clusters', projectId],
    queryFn: async ({signal}) =>
      (await listExternalClusters({path: {project_id: projectId}, signal, throwOnError: true}))
        .data as ExternalCluster[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

export const clusterKey = (projectId: string, clusterId?: string): (string | undefined)[] => [
  'cluster',
  projectId,
  clusterId,
];

export function useCluster(projectId: string, clusterId: string): UseQueryResult<Cluster> {
  return useQuery({
    queryKey: clusterKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      (await getClusterV2({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true}))
        .data as Cluster,
    refetchInterval: POLL.normal,
  });
}

/** Health of one cluster. Undefined until it is known. Uses the same query as `useClusterStates`. */
export function useClusterHealth(projectId: string, clusterId: string): ClusterHealth | undefined {
  return useQuery({
    queryKey: ['cluster-health', projectId, clusterId],
    queryFn: async ({signal}) =>
      (await getClusterHealthV2({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true}))
        .data as ClusterHealth,
    refetchInterval: POLL.overview,
    meta: {silent: true},
  }).data;
}

/** Whether a cluster can be asked for what runs inside of it. */
export function useClusterReady(projectId: string, cluster: Cluster): boolean {
  const health = useClusterHealth(projectId, cluster.id!);
  return !cluster.deletionTimestamp && isHealthy(cluster, health);
}

export interface ClusterState {
  health?: ClusterHealth;
  /** Undefined until the cluster is healthy. Before, it cannot be asked for its machines. */
  machines?: Required<Pick<MachineDeploymentStatus, 'replicas' | 'availableReplicas' | 'updatedReplicas'>>;
  deployments?: NodeDeployment[];
}

/** Health and machines of the given clusters, in the same order. */
export function useClusterStates(
  projectId: string,
  clusters: Cluster[],
  interval: number = POLL.overview,
): ClusterState[] {
  const path = (cluster: Cluster): {project_id: string; cluster_id: string} => ({
    project_id: projectId,
    cluster_id: cluster.id!,
  });
  const health = useQueries({
    queries: clusters.map(cluster => ({
      queryKey: ['cluster-health', projectId, cluster.id],
      queryFn: async ({signal}: {signal: AbortSignal}) =>
        (await getClusterHealthV2({path: path(cluster), signal, throwOnError: true})).data as ClusterHealth,
      refetchInterval: interval,
      // An unreachable cluster is a state to show, not an error to report every time.
      meta: {silent: true},
    })),
  });
  const deployments = useQueries({
    queries: clusters.map((cluster, i) => ({
      queryKey: ['machine-deployments', projectId, cluster.id],
      queryFn: async ({signal}: {signal: AbortSignal}) =>
        (await listMachineDeployments({path: path(cluster), signal, throwOnError: true})).data as NodeDeployment[],
      refetchInterval: interval,
      enabled: !cluster.deletionTimestamp && isHealthy(cluster, health[i]?.data),
      meta: {silent: true},
    })),
  });
  return clusters.map((_, i) => ({
    health: health[i]?.data,
    machines: sum(deployments[i]?.data),
    deployments: deployments[i]?.data,
  }));
}

function sum(deployments?: NodeDeployment[]): ClusterState['machines'] {
  return deployments?.reduce(
    (total, {status}) => ({
      replicas: total.replicas + (status?.replicas ?? 0),
      availableReplicas: total.availableReplicas + (status?.availableReplicas ?? 0),
      updatedReplicas: total.updatedReplicas + (status?.updatedReplicas ?? 0),
    }),
    {replicas: 0, availableReplicas: 0, updatedReplicas: 0},
  );
}
