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
import {getAdmins, listUser, type Admin, type User} from '@/api/generated';
import {POLL} from '@/api/query';

export const ACCOUNTS = ['accounts'];
export const ADMINS = ['admins'];

/** All users of the installation. Entries without a name never logged in. */
export function useAccounts(): UseQueryResult<User[]> {
  return useQuery({
    queryKey: ACCOUNTS,
    queryFn: async ({signal}) =>
      (((await listUser({signal, throwOnError: true})).data ?? []) as User[]).filter(({name, email}) => name && email),
    refetchInterval: POLL.normal,
  });
}

export function useAdmins(): UseQueryResult<Admin[]> {
  return useQuery({
    queryKey: ADMINS,
    queryFn: async ({signal}) => ((await getAdmins({signal, throwOnError: true})).data ?? []) as Admin[],
    refetchInterval: POLL.normal,
  });
}
