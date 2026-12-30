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
import {getSeedOverview, type SeedOverview} from '@/api/generated';
import {POLL} from '@/api/query';
import {useSeedNames} from '@/data/datacenters';
import type {Status} from '@/lib/clusters';

export interface Seed extends SeedOverview {
  /** Number of clusters by provider and datacenter. Not part of the generated type, see SeedOverview in the API. */
  providers?: Record<string, Record<string, number> | undefined>;
}

const read = async (name: string, signal: AbortSignal): Promise<Seed> =>
  (await getSeedOverview({path: {seed_name: name}, signal, throwOnError: true})).data as Seed;

/** All seeds that answer. A seed that cannot be reached must not hide the others. */
export function useSeeds(): UseQueryResult<Seed[]> {
  const names = useSeedNames().data;
  return useQuery({
    queryKey: ['seeds', names],
    queryFn: async ({signal}) => {
      const seeds = await Promise.allSettled((names ?? []).map(name => read(name, signal)));
      return seeds.flatMap(seed => (seed.status === 'fulfilled' && seed.value.name ? [seed.value] : []));
    },
    enabled: !!names,
    refetchInterval: POLL.normal,
  });
}

export function useSeed(name: string): UseQueryResult<Seed> {
  return useQuery({
    queryKey: ['seed', name],
    queryFn: ({signal}) => read(name, signal),
    refetchInterval: POLL.normal,
  });
}

const sum = (counts: number[]): number => counts.reduce((total, count) => total + count, 0);

export const datacentersOf = (seed: Seed): Record<string, number>[] =>
  Object.values(seed.providers ?? {}).map(datacenters => datacenters ?? {});

export const datacenterCount = (seed: Seed): number =>
  sum(datacentersOf(seed).map(datacenters => Object.keys(datacenters).length));

export const clusterCount = (seed: Seed): number =>
  sum(datacentersOf(seed).map(datacenters => sum(Object.values(datacenters))));

const TONES: Record<string, Status['tone']> = {Healthy: 'success', Unhealthy: 'warning', Terminating: 'error'};

export const seedStatus = ({phase}: Seed): Status => ({
  tone: TONES[phase ?? ''] ?? 'neutral',
  text: phase || 'Unknown',
});
