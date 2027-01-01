//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import type {StatusBadgeProps} from '@kubermatic/ui-kit';
import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import {z} from 'zod';
import {
  listClusterBackupStorageLocation,
  listNamespaceV2,
  type Cluster,
  type LabelSelector,
  type ClusterBackupStorageLocation as GeneratedStorageLocation,
} from '@/api/generated';
import {client} from '@/api/generated/client.gen';
import {POLL} from '@/api/query';

// The API description does not contain cluster backups, schedules and restores.
export type ResourceKind = 'clusterbackup' | 'clusterbackupschedule' | 'clusterrestore';

export interface ClusterResource {
  name: string;
  id?: string;
  spec: {
    clusterid?: string;
    includedNamespaces?: string[];
    status?: string;
    createdAt?: string;
    labelSelector?: LabelSelector;
  };
}

export interface ClusterBackup extends ClusterResource {
  spec: ClusterResource['spec'] & {ttl?: string; labels?: Record<string, string>};
}

export interface ClusterSchedule extends ClusterResource {
  spec: ClusterResource['spec'] & {schedule?: string};
}

export interface ClusterRestore extends ClusterResource {
  spec: ClusterResource['spec'] & {backupName?: string};
}

/** The API describes durations and certificates differently from what it sends, which is text. */
export interface StorageLocationSpec {
  objectStorage?: {bucket?: string; prefix?: string; caCert?: string};
  config?: Record<string, string>;
  backupSyncPeriod?: string | null;
  provider?: string;
}

export interface StorageLocation extends Omit<GeneratedStorageLocation, 'spec'> {
  spec?: StorageLocationSpec;
}

const url = (kind: ResourceKind): string => `/api/v2/projects/{project_id}/clusters/{cluster_id}/${kind}`;
const pathOf = (projectId: string, clusterId: string): Record<string, string> => ({
  project_id: projectId,
  cluster_id: clusterId,
});

export const resourcesKey = (kind: ResourceKind, projectId: string, clusterId = ''): string[] => [
  kind,
  projectId,
  clusterId,
];
export const storageLocationsKey = (projectId: string): string[] => ['storage-locations', projectId];

export function useClusterResources<T extends ClusterResource>(
  kind: ResourceKind,
  projectId: string,
  clusterId?: string,
): UseQueryResult<T[]> {
  return useQuery({
    queryKey: resourcesKey(kind, projectId, clusterId),
    queryFn: async ({signal}) =>
      (
        await client.get<T[], unknown, true>({
          url: url(kind),
          path: pathOf(projectId, clusterId!),
          signal,
          throwOnError: true,
        })
      ).data as T[],
    refetchInterval: POLL.normal,
    enabled: !!clusterId,
  });
}

export async function createClusterResource(
  kind: ResourceKind,
  projectId: string,
  clusterId: string,
  body: {name: string; spec: object},
): Promise<{name: string}> {
  const headers = {'Content-Type': 'application/json'};
  const path = pathOf(projectId, clusterId);
  await client.post<unknown, unknown, true>({url: url(kind), path, body, headers, throwOnError: true});
  return body;
}

export function deleteClusterResource(
  kind: ResourceKind,
  projectId: string,
  clusterId: string,
  name: string,
): Promise<unknown> {
  const path = {...pathOf(projectId, clusterId), name};
  return client.delete<unknown, unknown, true>({url: `${url(kind)}/{name}`, path, throwOnError: true});
}

export function useStorageLocations(projectId: string): UseQueryResult<StorageLocation[]> {
  return useQuery({
    queryKey: storageLocationsKey(projectId),
    queryFn: async ({signal}) =>
      (await listClusterBackupStorageLocation({path: {project_id: projectId}, signal, throwOnError: true}))
        .data as unknown as StorageLocation[],
    refetchInterval: POLL.normal,
  });
}

/** The names of the namespaces in a cluster. */
export function useNamespaces(projectId: string, clusterId: string, enabled = true): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['namespaces', projectId, clusterId],
    queryFn: async ({signal}) => {
      const path = {project_id: projectId, cluster_id: clusterId};
      const {data} = await listNamespaceV2({path, signal, throwOnError: true});
      return (data ?? []).map(({name}) => name ?? '');
    },
    refetchInterval: POLL.normal,
    enabled,
  });
}

/** The name the user gave to the storage location of a cluster. The API appends the project ID. */
export function storageLocationName(cluster?: Cluster): string {
  const name = cluster?.spec?.backupConfig?.backupStorageLocation?.name ?? '';
  return name.split('-').slice(0, -1).join('-');
}

const PHASES: [NonNullable<StatusBadgeProps['tone']>, string[]][] = [
  ['error', ['FailedValidation', 'Failed', 'Unavailable', 'Deleting']],
  ['success', ['New', 'Completed', 'Enabled', 'Available']],
  ['warning', ['WaitingForPluginOperationsPartiallyFailed', 'PartiallyFailed', 'FinalizingPartiallyFailed']],
  [
    'pending',
    ['Queued', 'ReadyToStart', 'WaitingForPluginOperations', 'FinalizingafterPluginOperations', 'InProgress'],
  ],
];

export function phaseStatus(phase = ''): {tone: NonNullable<StatusBadgeProps['tone']>; text: string} {
  const tone = PHASES.find(([, phases]) => phases.includes(phase))?.[0];
  return tone ? {tone, text: phase} : {tone: 'neutral', text: 'Unknown'};
}

export const isDone = (backup: ClusterBackup): boolean => phaseStatus(backup.spec.status).tone === 'success';

/** Go durations of hours, minutes and seconds. May be empty. */
export const duration = z
  .string()
  .regex(
    /^(0|[0-9]+h([0-5]?[0-9]m)?([0-5]?[0-9]s)?|[0-9]+m([0-5]?[0-9]s)?|[0-9]+s)?$/,
    'Duration must use hours, minutes and/or seconds in that order, with minutes and seconds below 60 after a larger ' +
      'unit (e.g., 168h, 24h10m10s or 2m10s).',
  );

export const SYNC_PERIOD_HINT =
  'Duration in hours, minutes and seconds (e.g., 1h or 2m10s). Defines how frequently to sync backup API objects from ' +
  'object storage. A value of 0 disables sync.';
