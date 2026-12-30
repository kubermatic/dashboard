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
import {createContext, useContext} from 'react';
import type {Datacenter, Preset} from '@/api/generated';

/** Where the forms for clusters and machines load their options from. */
export interface Cloud {
  projectId: string;
  datacenter: Datacenter;
  /** Set for an existing cluster. The API then uses its credentials. */
  clusterId?: string;
  preset?: Preset;
  /** Settings of the cluster at the provider, as in the request. Follows the form with a short delay. */
  spec: object;
  dualStack: boolean;
  /** The cluster gets no CSI driver, so there are no settings for it. */
  csiDisabled?: boolean;
}

export const CloudContext = createContext<Cloud | undefined>(undefined);

export function useCloud<Spec extends object>(): Omit<Cloud, 'spec'> & {spec: Spec} {
  const cloud = useContext(CloudContext);
  if (!cloud) {
    throw new Error('CloudContext is missing');
  }
  return cloud as Omit<Cloud, 'spec'> & {spec: Spec};
}

/**
 * Loads options from the provider. Pass no `load` while something is missing, such as the credentials. The key needs
 * everything that changes the result.
 */
export function useLookup<T>(
  key: readonly unknown[],
  load?: (options: {signal: AbortSignal; throwOnError: true}) => Promise<{data: unknown}>,
): UseQueryResult<T> {
  return useQuery({
    queryKey: ['cloud', ...key],
    queryFn: async ({signal}) => (await load!({signal, throwOnError: true})).data as T,
    enabled: !!load,
    staleTime: 60_000,
    // Wrong credentials stay wrong, and the field shows the error.
    retry: false,
    meta: {silent: true},
  });
}

type HeaderValues = Record<string, string | undefined>;

interface LoadOptions {
  path: {project_id: string; cluster_id: string; dc: string};
  headers: Record<string, string>;
  signal: AbortSignal;
  throwOnError: true;
}

interface OptionsSource {
  /** Loads with credentials or a preset. */
  project: (options: LoadOptions) => Promise<{data: unknown}>;
  /** Loads for an existing cluster. Missing for options that only a new cluster needs. */
  cluster?: (options: LoadOptions) => Promise<{data: unknown}>;
  /** Headers that a preset replaces. Nothing is loaded until all of them have a value. */
  credentials?: HeaderValues;
  /** More headers for `project`. */
  headers?: HeaderValues;
  /** Headers for `cluster`. */
  clusterHeaders?: HeaderValues;
  /** False while something else is missing, such as the zone for the sizes in this zone. */
  enabled?: boolean;
}

/** Loads options of the provider for a new or an existing cluster. Headers without a value are left out. */
export function useProviderOptions<T>(name: string, source: OptionsSource): UseQueryResult<T> {
  const {projectId, clusterId, datacenter, preset} = useCloud();
  const {credentials = {}, enabled = true} = source;
  const load = clusterId ? source.cluster : source.project;
  const values = clusterId ? source.clusterHeaders : {...credentials, Credential: preset?.name, ...source.headers};
  const headers = Object.fromEntries(
    Object.entries(values ?? {}).filter((entry): entry is [string, string] => !!entry[1]),
  );
  const ready = !!clusterId || !!preset || Object.values(credentials).every(Boolean);
  const path = {project_id: projectId, cluster_id: clusterId ?? '', dc: datacenter.metadata?.name ?? ''};
  return useLookup<T>(
    [name, path, headers],
    load && enabled && ready ? options => load({path, headers, ...options}) : undefined,
  );
}

/** Sorts a copy. Texts are compared without their case. */
export function sortBy<T>(list: readonly T[] | null | undefined, key: (item: T) => string | number | undefined): T[] {
  const keyOf = (item: T) => {
    const value = key(item) ?? 0;
    return typeof value === 'string' ? value.toLowerCase() : value;
  };
  return (list ?? []).toSorted((a, b) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0));
}
