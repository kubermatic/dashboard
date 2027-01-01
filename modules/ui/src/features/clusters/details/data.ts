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
  getClusterEventsV2,
  getClusterMetricsV2,
  getClusterUpgradesV2,
  listCniPluginVersionsForCluster,
  listProjectPresets,
  listSshKeysAssignedToClusterV2,
  type Cluster,
  type ClusterMetrics,
  type CniVersions,
  type Event,
  type MasterVersion,
  type Preset,
  type SshKey,
} from '@/api/generated';
import {ApiError} from '@/api/errors';
import {POLL} from '@/api/query';
import {getProvider} from '@/lib/clusters';
import {useClusterNodes} from '../nodes/data';

interface Options {
  path: {project_id: string; cluster_id: string};
  signal: AbortSignal;
  throwOnError: true;
}

/** Reads something that belongs to a cluster. A failure is not reported, because the page is useful without it. */
function useClusterPart<T>(
  name: string,
  projectId: string,
  clusterId: string,
  load: (options: Options) => Promise<{data: unknown}>,
  enabled = true,
): UseQueryResult<T> {
  return useQuery({
    queryKey: [name, projectId, clusterId],
    queryFn: async ({signal}) =>
      (await load({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true})).data as T,
    refetchInterval: POLL.normal,
    enabled,
    meta: {silent: true},
  });
}

export const clusterSshKeysKey = (projectId: string, clusterId: string): QueryKey => [
  'cluster-ssh-keys',
  projectId,
  clusterId,
];

export const useClusterSshKeys = (projectId: string, clusterId: string, enabled = true): UseQueryResult<SshKey[]> =>
  useClusterPart('cluster-ssh-keys', projectId, clusterId, listSshKeysAssignedToClusterV2, enabled);

export const useClusterEvents = (projectId: string, clusterId: string): UseQueryResult<Event[]> =>
  useClusterPart('cluster-events', projectId, clusterId, getClusterEventsV2);

export const useUpgrades = (projectId: string, clusterId: string, enabled: boolean): MasterVersion[] =>
  useClusterPart<MasterVersion[] | null>('cluster-upgrades', projectId, clusterId, getClusterUpgradesV2, enabled)
    .data ?? [];

export const useCniVersions = (projectId: string, clusterId: string, enabled: boolean): string[] =>
  useClusterPart<CniVersions>('cni-versions', projectId, clusterId, listCniPluginVersionsForCluster, enabled).data
    ?.versions ?? [];

/** Only a cluster with nodes has metrics. */
export function useClusterMetrics(projectId: string, clusterId: string, running: boolean): ClusterMetrics | undefined {
  const hasNodes = !!useClusterNodes(projectId, clusterId, running).data?.length;
  const metrics = useClusterPart<ClusterMetrics>(
    'cluster-metrics',
    projectId,
    clusterId,
    getClusterMetricsV2,
    running && hasNodes,
  );
  return running && hasNodes ? metrics.data : undefined;
}

export type PresetState = 'Active' | 'Disabled' | 'Deleted';

/** Whether the preset that the cluster was created with still exists. */
export function usePresetState(projectId: string, cluster: Cluster): PresetState | undefined {
  const {presetName, presetInvalidated} = cluster.annotations ?? {};
  const {data} = useQuery({
    queryKey: ['preset', projectId, presetName],
    queryFn: async ({signal}) => {
      try {
        const path = {project_id: projectId};
        // With a name the API answers with one preset instead of a list.
        return (await listProjectPresets({path, query: {name: presetName}, signal, throwOnError: true})).data as Preset;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
    enabled: !!presetName && !presetInvalidated,
    staleTime: Infinity,
    meta: {silent: true},
  });
  if (presetInvalidated || data === null) {
    return 'Deleted';
  }
  const provider = data?.providers?.find(({name}) => name === getProvider(cluster));
  return data && (data.enabled && provider?.enabled ? 'Active' : 'Disabled');
}
