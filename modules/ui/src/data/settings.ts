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

import {skipToken, useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useEffect} from 'react';
import {getKubermaticSettings, patchKubermaticSettings, type GlobalSettings} from '@/api/generated';
import {subscribe} from '@/api/live';
import {applyMergePatch, mergePatchOf, type MergePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';

export const ADMIN_SETTINGS = ['admin-settings'];

const DEFAULTS = {displayAPIDocs: true, enableExternalClusterImport: true} satisfies GlobalSettings;

/** Global settings. They arrive over a WebSocket, so the defaults apply until the first message. */
export function useAdminSettings(): GlobalSettings {
  return {...DEFAULTS, ...useLoadedAdminSettings()};
}

/** Global settings without defaults. Forms must wait for them, otherwise they would overwrite existing lists. */
export function useLoadedAdminSettings(): GlobalSettings | undefined {
  return useQuery<GlobalSettings>({queryKey: ADMIN_SETTINGS, queryFn: skipToken}).data;
}

export function useLiveAdminSettings(): void {
  const queryClient = useQueryClient();
  useEffect(
    () => subscribe<GlobalSettings>('/admin/settings', data => queryClient.setQueryData(ADMIN_SETTINGS, data)),
    [queryClient],
  );
}

/**
 * Saves changes of the global settings, and shows them at once. Pass only what changes: lists as a whole, and null for
 * something to remove. What already has the given value is not sent.
 */
export function usePatchAdminSettings(message = 'Updated the admin settings'): {
  patch: (change: MergePatch<GlobalSettings>, options?: {onSuccess?: () => void}) => void;
  isPending: boolean;
} {
  const queryClient = useQueryClient();
  const read = (): GlobalSettings | undefined => queryClient.getQueryData(ADMIN_SETTINGS);
  const write = (settings?: GlobalSettings): unknown => queryClient.setQueryData(ADMIN_SETTINGS, settings);
  // An answer does not contain the changes that are still waiting.
  const isLast = (): boolean => queryClient.isMutating({mutationKey: ADMIN_SETTINGS}) === 1;

  const {mutate, isPending} = useMutation({
    mutationKey: ADMIN_SETTINGS,
    // One request after the other, because the API replaces the whole object.
    scope: {id: 'admin-settings'},
    mutationFn: async (body: Record<string, unknown>) =>
      (await patchKubermaticSettings({body, throwOnError: true})).data as GlobalSettings,
    onMutate: body => {
      const previous = read();
      write(applyMergePatch(previous, body) as GlobalSettings);
      return previous;
    },
    onSuccess: settings => {
      if (isLast()) {
        write(settings);
      }
      notify.success(message);
    },
    onError: async (_error, _body, previous) => {
      if (isLast()) {
        write(previous);
        const {data} = await getKubermaticSettings();
        write(data ?? previous);
      }
    },
  });

  return {
    patch: (change, options) => {
      const body = mergePatchOf(change, read());
      if (Object.keys(body).length > 0) {
        mutate(body, options);
      } else {
        options?.onSuccess?.();
      }
    },
    isPending,
  };
}
