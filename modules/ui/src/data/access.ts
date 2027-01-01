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
  getUsersForProject,
  listServiceAccounts,
  listSshKeys,
  type ServiceAccount,
  type SshKey,
  type User,
} from '@/api/generated';
import {POLL} from '@/api/query';

export const sshKeysKey = (projectId: string): string[] => ['ssh-keys', projectId];
export const membersKey = (projectId: string): string[] => ['members', projectId];
export const serviceAccountsKey = (projectId: string): string[] => ['service-accounts', projectId];

export function useSshKeys(projectId: string, enabled = true): UseQueryResult<SshKey[]> {
  return useQuery({
    queryKey: sshKeysKey(projectId),
    queryFn: async ({signal}) =>
      (await listSshKeys({path: {project_id: projectId}, signal, throwOnError: true})).data as SshKey[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

export function useMembers(projectId: string, enabled = true): UseQueryResult<User[]> {
  return useQuery({
    queryKey: membersKey(projectId),
    queryFn: async ({signal}) =>
      (await getUsersForProject({path: {project_id: projectId}, signal, throwOnError: true})).data as User[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

export function useServiceAccounts(projectId: string, enabled = true): UseQueryResult<ServiceAccount[]> {
  return useQuery({
    queryKey: serviceAccountsKey(projectId),
    queryFn: async ({signal}) =>
      (await listServiceAccounts({path: {project_id: projectId}, signal, throwOnError: true})).data as ServiceAccount[],
    refetchInterval: POLL.normal,
    enabled,
  });
}
