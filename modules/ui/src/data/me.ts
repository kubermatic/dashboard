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

import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useEffect} from 'react';
import {getCurrentUser, patchCurrentUserSettings, type User, type UserSettings} from '@/api/generated';
import {subscribe} from '@/api/live';

export const ME = ['me'];
const DEFAULT_SETTINGS = {itemsPerPage: 10, collapseSidenav: false};

export const useMeQuery = () =>
  useQuery({
    queryKey: ME,
    queryFn: async ({signal}) => (await getCurrentUser({signal, throwOnError: true})).data,
    staleTime: Infinity,
  });

export const useMe = (): User | undefined => useMeQuery().data;

export function useUserSettings(): UserSettings & typeof DEFAULT_SETTINGS {
  return {...DEFAULT_SETTINGS, ...useMe()?.userSettings};
}

export function usePatchUserSettings(): (patch: UserSettings) => void {
  const queryClient = useQueryClient();
  const {mutate} = useMutation({
    mutationFn: async (patch: UserSettings) =>
      (await patchCurrentUserSettings({body: patch, throwOnError: true})).data as UserSettings,
    // Show the change at once, and take the server's answer when it arrives.
    onMutate: patch => update(patch),
    onSuccess: settings => update(settings),
    onError: () => queryClient.invalidateQueries({queryKey: ME}),
  });
  const update = (settings: UserSettings): void => {
    queryClient.setQueryData<User>(ME, me => me && {...me, userSettings: {...me.userSettings, ...settings}});
  };
  return mutate;
}

/** Keeps the user up to date, for example when an administrator changes a role. */
export function useLiveMe(): void {
  const queryClient = useQueryClient();
  useEffect(() => subscribe<User>('/me', me => queryClient.setQueryData(ME, me)), [queryClient]);
}
