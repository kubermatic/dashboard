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

import {useQuery, type QueryKey, type UseQueryResult} from '@tanstack/react-query';
import {
  getExternalCluster,
  getExternalClusterMachineDeployment,
  getExternalClusterMetrics,
  getExternalClusterUpgrades,
  listExternalClusterEvents,
  listExternalClusterMachineDeploymentEvents,
  listExternalClusterMachineDeploymentMetrics,
  listExternalClusterMachineDeploymentNodes,
  listExternalClusterMachineDeployments,
  listExternalClusterNodes,
  listExternalClusterNodesMetrics,
  listProjectProviderPresets,
  type ClusterMetrics,
  type Event,
  type ExternalCluster,
  type ExternalClusterMachineDeployment,
  type ExternalClusterNode,
  type MasterVersion,
  type NodeMetric,
  type PresetList,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {getExternalProvider} from '@/lib/clusters';

export const isImported = (cluster: ExternalCluster): boolean => cluster.labels?.['is-imported'] === 'true';

/** Also true for a cluster that somebody deleted at the provider. */
export function isDeleted({deletionTimestamp, status}: ExternalCluster): boolean {
  const notFound = /NotFound|Not Found/.test(status?.statusMessage ?? '');
  return !!deletionTimestamp || status?.state === 'Deleting' || (status?.state === 'Error' && notFound);
}

/** The pages of KubeOne clusters are separate from the ones of other external clusters. */
export const listPage = (cluster: ExternalCluster): string =>
  getExternalProvider(cluster) === 'kubeOne' ? 'kubeoneclusters' : 'externalclusters';

export const clusterPage = (projectId: string, cluster: ExternalCluster): string =>
  `/projects/${projectId}/clusters/${listPage(cluster)}/${cluster.id}`;

export const externalClustersKey = (projectId: string): QueryKey => ['external-clusters', projectId];
/** The cluster and everything that belongs to it. */
export const externalClusterKey = (projectId: string, clusterId?: string): QueryKey => [
  'external-cluster',
  projectId,
  clusterId,
];

interface Options {
  path: {project_id: string; cluster_id: string};
  signal: AbortSignal;
  throwOnError: true;
}

const METRICS_INTERVAL = 5_000;

/** Reads something that belongs to a cluster. */
function useExternalPart<T>(
  part: string,
  projectId: string,
  clusterId: string,
  load: (options: Options) => Promise<{data: unknown}>,
  enabled: boolean,
  refetchInterval: number = POLL.normal,
): UseQueryResult<T> {
  return useQuery({
    queryKey: [...externalClusterKey(projectId, clusterId), part],
    queryFn: async ({signal}) =>
      (await load({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true})).data as T,
    refetchInterval,
    enabled,
    meta: {silent: true},
  });
}

export function useExternalCluster(projectId: string, clusterId: string): UseQueryResult<ExternalCluster> {
  return useQuery({
    queryKey: externalClusterKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      (await getExternalCluster({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true}))
        .data as ExternalCluster,
    refetchInterval: POLL.normal,
  });
}

export const useExternalMachineDeployments = (
  projectId: string,
  clusterId: string,
  enabled = true,
): UseQueryResult<ExternalClusterMachineDeployment[]> =>
  useExternalPart('machine-deployments', projectId, clusterId, listExternalClusterMachineDeployments, enabled);

export const useExternalNodes = (
  projectId: string,
  clusterId: string,
  enabled: boolean,
): UseQueryResult<ExternalClusterNode[]> =>
  useExternalPart('nodes', projectId, clusterId, listExternalClusterNodes, enabled);

export const useExternalNodesMetrics = (projectId: string, clusterId: string, enabled: boolean): NodeMetric[] =>
  useExternalPart<NodeMetric[]>(
    'nodes-metrics',
    projectId,
    clusterId,
    listExternalClusterNodesMetrics,
    enabled,
    METRICS_INTERVAL,
  ).data ?? [];

export const useExternalMetrics = (
  projectId: string,
  clusterId: string,
  enabled: boolean,
): ClusterMetrics | undefined =>
  useExternalPart<ClusterMetrics>('metrics', projectId, clusterId, getExternalClusterMetrics, enabled, METRICS_INTERVAL)
    .data;

export const useExternalEvents = (projectId: string, clusterId: string): UseQueryResult<Event[]> =>
  useExternalPart('events', projectId, clusterId, listExternalClusterEvents, true);

export const useExternalUpgrades = (projectId: string, clusterId: string, enabled: boolean): MasterVersion[] =>
  useExternalPart<MasterVersion[] | null>('upgrades', projectId, clusterId, getExternalClusterUpgrades, enabled).data ??
  [];

interface DeploymentOptions extends Options {
  path: Options['path'] & {machinedeployment_id: string};
}

/** Reads a machine deployment or something that belongs to it. */
function useDeploymentPart<T>(
  part: string,
  [projectId, clusterId, deploymentId]: DeploymentIds,
  load: (options: DeploymentOptions) => Promise<{data: unknown}>,
  silent = true,
): UseQueryResult<T> {
  return useQuery({
    queryKey: [...externalClusterKey(projectId, clusterId), 'machine-deployment', deploymentId, part],
    queryFn: async ({signal}) => {
      const path = {project_id: projectId, cluster_id: clusterId, machinedeployment_id: deploymentId};
      return (await load({path, signal, throwOnError: true})).data as T;
    },
    refetchInterval: POLL.normal,
    meta: {silent},
  });
}

type DeploymentIds = [projectId: string, clusterId: string, deploymentId: string];

export const useExternalDeployment = (...ids: DeploymentIds): UseQueryResult<ExternalClusterMachineDeployment> =>
  useDeploymentPart('deployment', ids, getExternalClusterMachineDeployment, false);

export const useExternalDeploymentNodes = (...ids: DeploymentIds): UseQueryResult<ExternalClusterNode[]> =>
  useDeploymentPart('nodes', ids, listExternalClusterMachineDeploymentNodes);

export const useExternalDeploymentEvents = (...ids: DeploymentIds): UseQueryResult<Event[]> =>
  useDeploymentPart('events', ids, listExternalClusterMachineDeploymentEvents);

export const useExternalDeploymentMetrics = (...ids: DeploymentIds): UseQueryResult<NodeMetric[]> =>
  useDeploymentPart('metrics', ids, listExternalClusterMachineDeploymentMetrics);

/** Names of the presets with credentials for a provider. */
export function usePresetNames(projectId: string, provider: string): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['provider-presets', projectId, provider],
    queryFn: async ({signal}) => {
      const path = {project_id: projectId, provider_name: provider};
      const {data} = await listProjectProviderPresets({path, query: {disabled: false}, signal, throwOnError: true});
      return ((data as PresetList).items ?? []).map(({name}) => name ?? '').toSorted((a, b) => a.localeCompare(b));
    },
    enabled: !!provider,
  });
}
