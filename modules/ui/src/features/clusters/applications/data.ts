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

import {useQueries, useQuery, type UseQueryResult} from '@tanstack/react-query';
import {
  getApplicationDefinition,
  getApplicationSettings,
  listApplicationDefinitions,
  listApplicationInstallations,
  type Application,
  type ApplicationDefinition,
  type ApplicationDefinitionListItem,
  type ApplicationInstallation,
  type ApplicationVersion,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {toYaml} from '@/components/yaml-field';
import type {Status} from '@/lib/clusters';

const MANAGED_BY = 'apps.kubermatic.k8c.io/managed-by';
const TYPE = 'apps.kubermatic.k8c.io/type';
const DEFAULTED = 'apps.kubermatic.k8c.io/defaulted';
const ENFORCED = 'apps.kubermatic.k8c.io/enforced';

type Labelled = Pick<Application, 'labels' | 'annotations'>;

/** System applications are managed by KKP. */
export const isSystem = ({labels}: Labelled): boolean => labels?.[MANAGED_BY] === 'kkp';
export const isEnforced = ({annotations}: Labelled): boolean => annotations?.[ENFORCED] === 'true';
export const isDefaulted = ({annotations}: Labelled): boolean => annotations?.[DEFAULTED] === 'true';
/** The CNI is chosen with the network settings of a cluster, not from the list of applications. */
export const isCni = ({labels}: Labelled): boolean => labels?.[TYPE] === 'cni';

/** Identifies an application in a cluster. */
export const idOf = ({name, spec}: Application): string => `${spec?.namespace?.name}/${name}`;

export const titleOf = ({name, spec}: ApplicationDefinitionListItem): string => spec?.displayName || name || '';

export const logoOf = ({spec}: ApplicationDefinitionListItem): string | undefined =>
  spec?.logo && spec.logoFormat ? `data:image/${spec.logoFormat};base64,${spec.logo}` : undefined;

/** Where the chart comes from: "helm" or "git". */
export const sourceOf = (version?: ApplicationVersion): string | undefined =>
  Object.entries(version?.template?.source ?? {}).find(([, source]) => !!source)?.[0];

/** The state of an installed application. Undefined for one that will be installed with a new cluster. */
export function statusOf(application: ApplicationInstallation): (Status & {message?: string}) | undefined {
  if (application.deletionTimestamp) {
    return {tone: 'error', text: 'Deleting'};
  }
  if (!application.status) {
    return undefined;
  }
  const conditions = application.status.conditions ?? [];
  if (conditions.length === 0) {
    return {tone: 'pending', text: 'Pending', message: 'No status available'};
  }
  const sentence = (text = ''): string => (text && !text.endsWith('.') ? `${text}.` : text);
  const failing = conditions.find(({status}) => status === 'False');
  if (failing) {
    const advice = 'Please check your configuration or contact your KKP Administrator.';
    return {tone: 'error', text: 'Failed', message: `${sentence(failing.message)} ${advice}`.trim()};
  }
  const unknown = conditions.find(({status}) => status === 'Unknown');
  if (unknown) {
    const message = `Application is in an unknown state: ${sentence(unknown.message)}`;
    return {tone: 'warning', text: 'Unknown', message};
  }
  return {tone: 'success', text: 'Ready'};
}

/** Orders versions such as "v1.10.0" and "1.9.0-rc.1". A pre-release comes before its release. */
export function compareVersions(a: string, b: string): number {
  const split = (version: string): [string, string] => {
    const [core = '', ...pre] = version.replace(/^v/, '').split('-');
    return [core, pre.join('-')];
  };
  const [coreA, preA] = split(a);
  const [coreB, preB] = split(b);
  const compare = (x: string, y: string): number => x.localeCompare(y, 'en', {numeric: true});
  return compare(coreA, coreB) || (preA && preB ? compare(preA, preB) : Number(!preA) - Number(!preB));
}

/** The version to offer first: the default one if it exists, otherwise the newest. */
export function defaultVersionOf({spec}: ApplicationDefinition): string {
  const versions = (spec?.versions ?? []).flatMap(({version}) => version || []);
  return spec?.defaultVersion && versions.includes(spec.defaultVersion)
    ? spec.defaultVersion
    : (versions.toSorted(compareVersions).at(-1) ?? '');
}

const hasKeys = (value: unknown): boolean => !!value && Object.keys(value).length > 0;

export const valuesOf = (spec: {valuesBlock?: string; values?: unknown} = {}): string =>
  spec.valuesBlock || (hasKeys(spec.values) ? toYaml(spec.values) : '');

export const defaultValuesOf = ({spec}: ApplicationDefinition): string =>
  valuesOf({valuesBlock: spec?.defaultValuesBlock, values: spec?.defaultValues});

/** What gets installed for a default or enforced application. */
export function toApplication(definition: ApplicationDefinition, defaultNamespace?: string): Application {
  const {name = '', labels = {}, spec} = definition;
  return {
    name,
    namespace: defaultNamespace || name,
    labels,
    annotations: {...(spec?.default && {[DEFAULTED]: 'true'}), ...(spec?.enforced && {[ENFORCED]: 'true'})},
    spec: {
      applicationRef: {name, version: defaultVersionOf(definition)},
      namespace: spec?.defaultNamespace ?? {name, create: true},
      valuesBlock: defaultValuesOf(definition),
    },
  };
}

/** Adds the applications that are missing. */
export function mergeApplications(applications: Application[], more: Application[]): Application[] {
  const ids = new Set(applications.map(idOf));
  return [...applications, ...more.filter(application => !ids.has(idOf(application)))];
}

// The page of the admin panel uses the same key.
const DEFINITIONS = ['application-definitions'];
export const applicationsKey = (projectId: string, clusterId: string): string[] => [
  'applications',
  projectId,
  clusterId,
];

export function useDefinitions(): UseQueryResult<ApplicationDefinitionListItem[]> {
  return useQuery({
    queryKey: DEFINITIONS,
    queryFn: async ({signal}) =>
      ((await listApplicationDefinitions({signal, throwOnError: true})).data ?? []) as ApplicationDefinitionListItem[],
    refetchInterval: POLL.slow,
  });
}

const definitionQuery = (
  name: string,
): {queryKey: string[]; queryFn: (context: {signal: AbortSignal}) => Promise<ApplicationDefinition>} => ({
  queryKey: ['application-definition', name],
  queryFn: async ({signal}) =>
    (await getApplicationDefinition({path: {appdef_name: name}, signal, throwOnError: true}))
      .data as ApplicationDefinition,
});

/** All about an application, with its versions and default values. */
export const useDefinition = (name: string): UseQueryResult<ApplicationDefinition> => useQuery(definitionQuery(name));

interface DefinitionDetails {
  definitions: ApplicationDefinition[];
  isPending: boolean;
  /** Why a definition is missing. */
  error: Error | null;
  /** Requests the missing definitions again. */
  retry: () => void;
}

/** The definitions with the given names. Leaves out what is not loaded yet, or cannot be loaded. */
export function useDefinitionDetails(names: string[]): DefinitionDetails {
  return useQueries({
    queries: [...new Set(names)].map(name => ({
      ...definitionQuery(name),
      staleTime: POLL.slow,
      meta: {silent: true},
    })),
    combine: results => ({
      definitions: results.flatMap(({data}) => data ?? []),
      isPending: results.some(result => result.isPending),
      error: results.find(result => result.isLoadingError)?.error ?? null,
      retry: () => results.forEach(result => result.isLoadingError && void result.refetch()),
    }),
  });
}

interface DefaultApplications {
  /** Undefined until all of them are loaded. */
  data?: Application[];
  /** Why they cannot be loaded. */
  error: Error | null;
  retry: () => void;
}

/**
 * What KKP installs in new clusters of a datacenter unless the user removes it. Do not go on without them: for the API,
 * a missing application is one that the user does not want.
 */
export function useDefaultApplications(datacenter: string): DefaultApplications {
  const list = useDefinitions();
  const namespace = useDefaultNamespace();
  const names = (list.data ?? [])
    .filter(({spec}) => spec?.default || spec?.enforced)
    .filter(({spec}) => !spec?.selector?.datacenters?.length || spec.selector.datacenters.includes(datacenter))
    .map(({name}) => name ?? '');
  const details = useDefinitionDetails(names);
  const error = list.isLoadingError ? list.error : details.error;
  const isLoaded = !error && !list.isPending && !namespace.isPending && !details.isPending;
  return {
    data: isLoaded ? details.definitions.map(definition => toApplication(definition, namespace.data)) : undefined,
    error,
    retry: () => {
      // A definition that is gone is not in the new list any more.
      void list.refetch();
      details.retry();
    },
  };
}

/** The namespace for new applications, if the administrators have set one. */
export function useDefaultNamespace(): UseQueryResult<string> {
  return useQuery({
    queryKey: ['application-settings'],
    queryFn: async ({signal}) =>
      (await getApplicationSettings({signal, throwOnError: true})).data?.defaultNamespace ?? '',
    staleTime: POLL.slow,
  });
}

export function useApplications(
  projectId: string,
  clusterId: string,
  enabled: boolean,
): UseQueryResult<ApplicationInstallation[]> {
  return useQuery({
    queryKey: applicationsKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      ((
        await listApplicationInstallations({
          path: {project_id: projectId, cluster_id: clusterId},
          signal,
          throwOnError: true,
        })
      ).data ?? []) as ApplicationInstallation[],
    refetchInterval: POLL.normal,
    enabled,
  });
}
