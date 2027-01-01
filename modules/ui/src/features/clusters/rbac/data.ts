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
  bindUserToClusterRoleV2,
  bindUserToRoleV2,
  listClusterRoleBindingV2,
  listClusterRoleNamesV2,
  listClusterServiceAccount,
  listNamespaceV2,
  listRoleBindingV2,
  listRoleNamesV2,
  unbindUserFromClusterRoleBindingV2,
  unbindUserFromRoleBindingV2,
  type ClusterRoleName,
  type ClusterServiceAccount,
  type RoleBinding,
  type RoleName,
  type RoleUser,
} from '@/api/generated';
import {POLL} from '@/api/query';

export type Kind = 'ServiceAccount' | 'User' | 'Group';

/** Gives one user, group or service account a role. */
export interface Access {
  kind: Kind;
  name: string;
  /** Of a service account. */
  subjectNamespace?: string;
  role: string;
  /** Where the role applies. Undefined for the whole cluster. */
  namespace?: string;
}

const serviceAccountsKey = (projectId: string, clusterId: string): string[] => [
  'cluster-service-accounts',
  projectId,
  clusterId,
];
const bindingsKey = (projectId: string, clusterId: string): string[] => ['cluster-bindings', projectId, clusterId];

/** What changes with service accounts and bindings. */
export const rbacKeys = (projectId: string, clusterId: string): QueryKey[] => [
  serviceAccountsKey(projectId, clusterId),
  bindingsKey(projectId, clusterId),
];

export function useClusterServiceAccounts(
  projectId: string,
  clusterId: string,
  enabled = true,
): UseQueryResult<ClusterServiceAccount[]> {
  return useQuery({
    queryKey: serviceAccountsKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      ((
        await listClusterServiceAccount({
          path: {project_id: projectId, cluster_id: clusterId},
          signal,
          throwOnError: true,
        })
      ).data ?? []) as ClusterServiceAccount[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

export function useClusterNamespaces(projectId: string, clusterId: string): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['namespaces', projectId, clusterId],
    queryFn: async ({signal}) => {
      const path = {project_id: projectId, cluster_id: clusterId};
      const {data} = await listNamespaceV2({path, signal, throwOnError: true});
      return (data ?? []).map(({name}) => name ?? '');
    },
    refetchInterval: POLL.normal,
  });
}

/** Turns bindings into one entry for each subject. */
export const toAccess = (bindings: RoleBinding[]): Access[] =>
  bindings.flatMap(({roleRefName = '', namespace, subjects = []}) =>
    (subjects ?? []).map(subject => ({
      kind: subject.kind as Kind,
      name: subject.name ?? '',
      subjectNamespace: subject.namespace,
      role: roleRefName,
      namespace: namespace || undefined,
    })),
  );

export function useAccess(projectId: string, clusterId: string, enabled: boolean): UseQueryResult<Access[]> {
  return useQuery({
    queryKey: bindingsKey(projectId, clusterId),
    queryFn: async ({signal}) => {
      const options = {path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true} as const;
      const [cluster, namespaced] = await Promise.all([listClusterRoleBindingV2(options), listRoleBindingV2(options)]);
      return toAccess([...((cluster.data ?? []) as RoleBinding[]), ...((namespaced.data ?? []) as RoleBinding[])]);
    },
    refetchInterval: POLL.normal,
    enabled,
  });
}

/** The roles that can be given. The ones for namespaces come with the namespaces that have them. */
export function useRoles(projectId: string, clusterId: string, namespaced: boolean): UseQueryResult<RoleName[]> {
  return useQuery({
    queryKey: ['cluster-roles', projectId, clusterId, {namespaced}],
    queryFn: async ({signal}) => {
      const list = namespaced ? listRoleNamesV2 : listClusterRoleNamesV2;
      const {data} = await list({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true});
      return ((data ?? []) as (RoleName | ClusterRoleName)[]).toSorted((a, b) =>
        (a.name ?? '').localeCompare(b.name ?? ''),
      );
    },
    refetchInterval: POLL.normal,
  });
}

function subjectOf({kind, name, subjectNamespace}: Access): RoleUser {
  switch (kind) {
    case 'User':
      return {userEmail: name};
    case 'Group':
      return {group: name};
    case 'ServiceAccount':
      return {serviceAccount: name, serviceAccountNamespace: subjectNamespace};
  }
}

export function grant(projectId: string, clusterId: string, access: Access, oidcGroup?: boolean): Promise<unknown> {
  const {role, namespace} = access;
  const path = {project_id: projectId, cluster_id: clusterId, role_id: role};
  const body = {...subjectOf(access), oidcGroup};
  return namespace
    ? bindUserToRoleV2({path: {...path, namespace}, body, throwOnError: true})
    : bindUserToClusterRoleV2({path, body, throwOnError: true});
}

export function revoke(projectId: string, clusterId: string, access: Access): Promise<unknown> {
  const {role, namespace} = access;
  const path = {project_id: projectId, cluster_id: clusterId, role_id: role};
  const body = subjectOf(access);
  return namespace
    ? unbindUserFromRoleBindingV2({path: {...path, namespace}, body, throwOnError: true})
    : unbindUserFromClusterRoleBindingV2({path, body, throwOnError: true});
}
