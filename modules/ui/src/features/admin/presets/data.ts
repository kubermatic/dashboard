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
import {getPresetStats, listPresets, listProviderPresets, type Preset, type PresetStats} from '@/api/generated';
import {useDatacenters} from '@/data/datacenters';
import {PRESET_PROVIDERS} from './providers';

const PRESETS = ['admin-presets'];
/** Everything about presets, to load it again after a change. */
export const ALL_PRESETS = PRESETS;

export function usePresets(provider: string, datacenter: string): UseQueryResult<Preset[]> {
  return useQuery({
    queryKey: [...PRESETS, {provider, datacenter}],
    queryFn: async ({signal}) => {
      const {data} = provider
        ? await listProviderPresets({
            path: {provider_name: provider},
            query: {disabled: true, ...(datacenter && {datacenter})},
            signal,
            throwOnError: true,
          })
        : await listPresets({query: {disabled: true}, signal, throwOnError: true});
      return data?.items ?? [];
    },
  });
}

/** How many clusters and templates use the presets, by name. */
export function usePresetStats(presets: Preset[] = []): Record<string, PresetStats | undefined> {
  const names = presets.map(({name = ''}) => name);
  const {data} = useQuery({
    queryKey: [...PRESETS, 'stats', names],
    queryFn: async ({signal}) => {
      const stats = await Promise.allSettled(
        names.map(async name => {
          const {data} = await getPresetStats({path: {preset_name: name}, signal, throwOnError: true});
          return [name, data as PresetStats] as const;
        }),
      );
      return Object.fromEntries(stats.flatMap(result => (result.status === 'fulfilled' ? [result.value] : [])));
    },
    enabled: names.length > 0,
    placeholderData: previous => previous,
  });
  return data ?? {};
}

/** Providers that a preset can have: those of the datacenters, and those of external clusters. */
export function usePresetProviders(): string[] {
  const configured = (useDatacenters().data ?? []).map(({spec}) => spec?.provider ?? '');
  return [...new Set([...configured, 'aks', 'eks', 'gke'])].filter(provider => provider in PRESET_PROVIDERS);
}
