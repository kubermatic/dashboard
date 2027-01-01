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
import {edition} from '@edition';
import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import {
  getAdmissionPlugins,
  getAdmissionPluginsConfiguration,
  getApplicationDefinition,
  listSystemLabels,
  listVersionsByCniPlugin,
  type ApplicationDefinition,
  type CniVersions,
  type Datacenter,
  type ResourceLabelMap,
  type UserClusterAdmissionPluginsConfiguration,
} from '@/api/generated';
import {useSeedSettings} from '@/data/datacenters';
import {useFeatureGates} from '@/data/projects';
import {useLoadedAdminSettings} from '@/data/settings';
import type {Provider} from '@/lib/clusters';
import {toRules, type SpecRules} from './rules';
import {ADMISSION_PLUGINS, type Cni} from './values';

/** What administrators allow or enforce. Undefined while something is loading. */
export function useSpecRules(datacenter?: Datacenter, provider?: Provider): SpecRules | undefined {
  const settings = useLoadedAdminSettings();
  const seed = useSeedSettings(datacenter?.spec?.seed);
  const gates = useFeatureGates();
  const plugins = useQuery({
    queryKey: ['admission-plugins-configuration'],
    queryFn: async ({signal}) =>
      ((await getAdmissionPluginsConfiguration({signal, throwOnError: true})).data ??
        {}) as UserClusterAdmissionPluginsConfiguration,
    // Without the configuration there are just no defaults.
    meta: {silent: true},
  });
  const labels = useQuery({
    queryKey: ['system-labels'],
    queryFn: async ({signal}) => (await listSystemLabels({signal, throwOnError: true})).data as ResourceLabelMap,
    staleTime: Infinity,
  });

  if (!settings || !datacenter || (datacenter.spec?.seed && seed.isPending) || gates.isPending || plugins.isPending) {
    return undefined;
  }
  const {enabled = false, enforced = false, defaultConfig} = plugins.data?.eventRateLimit ?? {};
  return toRules({
    provider,
    datacenter,
    // Without the settings of the seed, what depends on them is just not offered, like in the classic UI.
    seed: seed.data,
    settings,
    eventRateLimit: {enabled, enforced, defaults: defaultConfig},
    isEnterprise: edition.isEnterprise,
    sshKeys: !gates.data?.disableUserSSHKey,
    restrictedLabels: labels.data?.cluster,
  });
}

/** Admission plugins of a Kubernetes version that KKP can configure. */
export function useAdmissionPlugins(version: string): string[] {
  const {data = []} = useQuery({
    queryKey: ['admission-plugins', version],
    queryFn: async ({signal}) => (await getAdmissionPlugins({path: {version}, signal, throwOnError: true})).data ?? [],
    staleTime: Infinity,
    enabled: !!version,
  });
  return data.filter(plugin => ADMISSION_PLUGINS.includes(plugin));
}

export function useCniVersions(cni: Cni): UseQueryResult<CniVersions> {
  return useQuery({
    queryKey: ['cni-versions', cni],
    queryFn: async ({signal}) =>
      (await listVersionsByCniPlugin({path: {cni_plugin_type: cni}, signal, throwOnError: true})).data as CniVersions,
    staleTime: Infinity,
    enabled: cni !== 'none',
  });
}

/** The default values of Cilium as YAML. */
export function useCiliumValues(enabled: boolean): UseQueryResult<string> {
  return useQuery({
    queryKey: ['application-definition', 'cilium', 'values'],
    queryFn: async ({signal}) => {
      const {data} = await getApplicationDefinition({path: {appdef_name: 'cilium'}, signal, throwOnError: true});
      return (data as ApplicationDefinition).spec?.defaultValuesBlock ?? '';
    },
    staleTime: Infinity,
    enabled,
  });
}
