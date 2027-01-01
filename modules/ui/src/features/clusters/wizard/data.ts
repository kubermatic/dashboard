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
  getClusterTemplate,
  getDefaultCluster,
  listProjectProviderPresets,
  listVersionsByProvider,
  type Cluster,
  type ClusterTemplate,
  type MasterVersion,
  type Preset,
  type PresetList,
} from '@/api/generated';

/** Kubernetes versions for new clusters, the newest first. */
export function useMasterVersions(provider: string): UseQueryResult<MasterVersion[]> {
  return useQuery({
    queryKey: ['master-versions', provider],
    queryFn: async ({signal}) => {
      const {data} = await listVersionsByProvider({path: {provider_name: provider}, signal, throwOnError: true});
      return ((data ?? []) as MasterVersion[]).toReversed();
    },
    throwOnError: true,
  });
}

/** What the administrators have set for new clusters in a datacenter. */
export function useDefaultCluster(provider: string, datacenter: string, enabled: boolean): UseQueryResult<Cluster> {
  return useQuery({
    queryKey: ['default-cluster', provider, datacenter],
    queryFn: async ({signal}) =>
      (await getDefaultCluster({path: {provider_name: provider, dc: datacenter}, signal, throwOnError: true}))
        .data as Cluster,
    enabled,
    throwOnError: true,
  });
}

/** The presets that users of the project can select. */
export function useProjectPresets(projectId: string, provider: string, datacenter: string): UseQueryResult<Preset[]> {
  return useQuery({
    queryKey: ['project-presets', projectId, provider, datacenter],
    queryFn: async ({signal}) => {
      const {data} = await listProjectProviderPresets({
        path: {project_id: projectId, provider_name: provider},
        query: {datacenter, disabled: false},
        signal,
        throwOnError: true,
      });
      return ((data as PresetList).items ?? []).toSorted((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
    },
  });
}

export function useClusterTemplate(projectId: string, id?: string): UseQueryResult<ClusterTemplate> {
  return useQuery({
    queryKey: ['cluster-template', projectId, id],
    queryFn: async ({signal}) =>
      (await getClusterTemplate({path: {project_id: projectId, template_id: id!}, signal, throwOnError: true}))
        .data as ClusterTemplate,
    enabled: !!id,
    // The form starts with it, so it must not be an old one.
    gcTime: 0,
    refetchOnWindowFocus: false,
    throwOnError: true,
  });
}
