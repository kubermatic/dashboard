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
import {getSeedSettings, listDatacenters, listSeedNames, type Datacenter, type SeedSettings} from '@/api/generated';

const MINUTE = 60_000;

export const DATACENTERS = ['datacenters'];

const byName = (a: Datacenter, b: Datacenter): number => (a.metadata?.name ?? '').localeCompare(b.metadata?.name ?? '');

export function useDatacenters(): UseQueryResult<Datacenter[]> {
  return useQuery({
    queryKey: DATACENTERS,
    queryFn: async ({signal}) =>
      ((await listDatacenters({signal, throwOnError: true})).data as Datacenter[]).toSorted(byName),
    refetchInterval: MINUTE,
  });
}

/** Names of the seed clusters, sorted. */
export function useSeedNames(): UseQueryResult<string[]> {
  return useQuery({
    queryKey: ['seed-names'],
    queryFn: async ({signal}) => ((await listSeedNames({signal, throwOnError: true})).data as string[]).toSorted(),
    refetchInterval: MINUTE,
  });
}

export function useDatacenter(name?: string): Datacenter | undefined {
  return useDatacenters().data?.find(({metadata}) => metadata?.name === name);
}

/** Settings of the seed cluster that manages a datacenter. */
export function useSeedSettings(seed?: string): SeedSettings | undefined {
  return useQuery({
    queryKey: ['seed-settings', seed],
    queryFn: async ({signal}) =>
      (await getSeedSettings({path: {seed_name: seed!}, signal, throwOnError: true})).data as SeedSettings,
    refetchInterval: MINUTE,
    enabled: !!seed,
  }).data;
}
