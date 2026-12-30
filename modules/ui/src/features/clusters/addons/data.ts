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
import {listAddonConfigs, listAddonsV2, type Addon, type AddonConfig, type AddonFormControl} from '@/api/generated';
import {client} from '@/api/generated/client.gen';
import {POLL} from '@/api/query';

export const addonsKey = (projectId: string, clusterId: string): string[] => ['addons', projectId, clusterId];

export function useAddons(projectId: string, clusterId: string, enabled: boolean): UseQueryResult<Addon[]> {
  return useQuery({
    queryKey: addonsKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      ((await listAddonsV2({path: {project_id: projectId, cluster_id: clusterId}, signal, throwOnError: true})).data ??
        []) as Addon[],
    refetchInterval: POLL.normal,
    enabled,
  });
}

/** Names of the addons that administrators offer. */
export function useAccessibleAddons(): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['accessible-addons'],
    // The generated function sends a POST, because the API describes this address wrongly.
    queryFn: async ({signal}) =>
      ((await client.get({url: '/api/v1/addons', signal, throwOnError: true})).data ?? []) as string[],
  });
}

/** Descriptions, logos and forms of addons. An addon can lack them. */
export function useAddonConfigs(): UseQueryResult<AddonConfig[]> {
  return useQuery({
    queryKey: ['addon-configs'],
    queryFn: async ({signal}) => ((await listAddonConfigs({signal, throwOnError: true})).data ?? []) as AddonConfig[],
    refetchInterval: POLL.slow,
  });
}

export const logoOf = ({spec}: AddonConfig = {}): string | undefined =>
  spec?.logo && spec.logoFormat ? `data:image/${spec.logoFormat};base64,${spec.logo}` : undefined;

/** Descriptions can contain HTML. Only their text is shown. */
export const textOf = (html = ''): string => new DOMParser().parseFromString(html, 'text/html').body.textContent.trim();

/** The variables after a change. The API replaces all of them, so the ones without a field must stay. */
export const mergeVariables = (
  old: Record<string, unknown> | undefined,
  controls: AddonFormControl[],
  values: unknown[],
): Record<string, unknown> => ({
  ...old,
  ...Object.fromEntries(controls.map(({internalName = ''}, i) => [internalName, values[i]])),
});
