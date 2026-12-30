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

import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import {
  getBackupDestinationNames,
  listProjectEtcdBackupConfig,
  listProjectEtcdRestore,
  type EtcdBackupConfig,
  type EtcdRestore,
} from '@/api/generated';
import {POLL} from '@/api/query';

export type BackupType = 'automatic' | 'snapshot';

/** Matches the lists of all types. */
export const backupsKey = (projectId: string): string[] => ['backups', projectId];
export const restoresKey = (projectId: string): string[] => ['etcd-restores', projectId];

interface BackupOptions {
  /** All backups when not set. */
  type?: BackupType;
  interval?: number;
  enabled?: boolean;
}

export function useBackups(
  projectId: string,
  {type, interval = POLL.normal, enabled}: BackupOptions = {},
): UseQueryResult<EtcdBackupConfig[]> {
  return useQuery({
    queryKey: [...backupsKey(projectId), {type}],
    queryFn: async ({signal}) =>
      (
        await listProjectEtcdBackupConfig({
          path: {project_id: projectId},
          query: type && {type},
          signal,
          throwOnError: true,
        })
      ).data as EtcdBackupConfig[],
    refetchInterval: interval,
    enabled,
  });
}

export function useRestores(projectId: string, enabled = true): UseQueryResult<EtcdRestore[]> {
  return useQuery({
    queryKey: restoresKey(projectId),
    queryFn: async ({signal}) =>
      (await listProjectEtcdRestore({path: {project_id: projectId}, signal, throwOnError: true})).data as EtcdRestore[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

/** Where the backups of a cluster can be stored. This depends on its seed. */
export function useBackupDestinations(projectId: string, clusterId: string): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['backup-destinations', projectId, clusterId],
    queryFn: async ({signal}) =>
      (
        await getBackupDestinationNames({
          path: {project_id: projectId, cluster_id: clusterId},
          signal,
          throwOnError: true,
        })
      ).data ?? [],
    enabled: !!clusterId,
  });
}
