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

import {z} from 'zod';
import type {
  Datacenter,
  GlobalSettings,
  NodeCloudSpec,
  NodeDeployment,
  OperatingSystemSpec,
  Project,
} from '@/api/generated';
import type {KeyValueError, KeyValuePair} from '@kubermatic/ui-kit';
import type {Provider} from '@/lib/clusters';
import {labelErrors, toLabels, toPairs} from '@/lib/labels';
import {mergePatchOf, replacePatch, type MergePatch} from '@/lib/merge-patch';
import {integer, resourceName} from '@/lib/validation';
import {PROVIDER_FORMS} from '../providers';

export const OPERATING_SYSTEMS = {
  ubuntu: 'Ubuntu',
  flatcar: 'Flatcar',
  amzn2: 'Amazon Linux 2',
  rhel: 'RHEL',
  rockylinux: 'Rocky Linux',
} as const satisfies Record<keyof OperatingSystemSpec, string>;
export type OperatingSystem = keyof typeof OPERATING_SYSTEMS;
const SYSTEM_KEYS = Object.keys(OPERATING_SYSTEMS) as OperatingSystem[];

const PROFILE = 'k8c.io/operating-system-profile';
// Used by KKP itself.
const INTERNAL_ANNOTATIONS = ['reconciliation.kubermatic.k8c.io/skip-router', PROFILE];
const MAX_REPLICAS = 1000;

export interface TaintValue {
  key: string;
  value: string;
  effect: string;
}

export const TAINT_EFFECTS = ['NoSchedule', 'PreferNoSchedule', 'NoExecute'];

export interface NodesValues {
  name: string;
  /** Only in the dialog. New clusters use the version of the cluster. */
  kubelet: string;
  replicas: number | null;
  minReplicas: number | null;
  maxReplicas: number | null;
  os: OperatingSystem | '';
  upgradeOnBoot: boolean;
  disableAutoUpdate: boolean;
  rhel: {user: string; password: string; offlineToken: string};
  /** Static network, only for Flatcar. */
  network: {cidr: string; gateway: string; dnsServers: string[]};
  /** Operating system profile. */
  osp: string;
  labels: KeyValuePair[];
  annotations: KeyValuePair[];
  taints: TaintValue[];
  deploymentLabels: KeyValuePair[];
  deploymentAnnotations: KeyValuePair[];
  /** Values of the provider. */
  cloud: object;
  /** What the user cannot change, but the form needs. */
  fixed: {
    /** Is offered even if it is not allowed any more. */
    os: OperatingSystem | '';
    restrictedLabels: string[];
    restrictedAnnotations: string[];
    /** Hidden and protected annotations. They are sent back as they are. */
    annotations: Record<string, string>;
    deploymentAnnotations: Record<string, string>;
  };
}

/** Providers for which the form does not ask for the number of machines, and the number for new ones. */
const FIXED_REPLICAS: Partial<Record<Provider, number>> = {edge: 0, baremetal: 1};
export const hasReplicas = (provider: Provider): boolean => FIXED_REPLICAS[provider] === undefined;

const ip = z.union([z.literal(''), z.ipv4(), z.ipv6()], 'Invalid pattern. Should be a valid IPv4 or IPv6 address.');
const cidr = z.union(
  [z.literal(''), z.cidrv4(), z.cidrv6()],
  'Invalid pattern. Use CIDR notation, i.e. 192.168.1.0/24.',
);
const pairs = z.array(z.object({key: z.string(), value: z.string()}));

export function nodesSchema(provider: Provider): z.ZodType<NodesValues, NodesValues> {
  return z
    .object({
      name: resourceName('Name').or(z.literal('')),
      kubelet: z.string(),
      replicas: z.number().nullable(),
      minReplicas: z.number().nullable(),
      maxReplicas: z.number().nullable(),
      os: z.custom<OperatingSystem | ''>(Boolean, 'No operating system supported. Please contact your administrator.'),
      upgradeOnBoot: z.boolean(),
      disableAutoUpdate: z.boolean(),
      rhel: z.object({user: z.string(), password: z.string(), offlineToken: z.string()}),
      network: z.object({
        cidr,
        gateway: ip,
        dnsServers: z.array(z.string()).refine(ips => ips.every(entry => ip.safeParse(entry).success), {
          message: 'Input has to be a valid IPv4 or IPv6 address',
        }),
      }),
      osp: resourceName('OSP').or(z.literal('')),
      labels: pairs,
      annotations: pairs,
      taints: z.array(z.object({key: z.string(), value: z.string(), effect: z.string()})),
      deploymentLabels: pairs,
      deploymentAnnotations: pairs,
      cloud: PROVIDER_FORMS[provider]?.nodes?.schema ?? z.object({}),
      fixed: z.custom<NodesValues['fixed']>(),
    })
    .superRefine((values, context) => {
      const add = (path: PropertyKey[], message?: unknown): void => {
        if (message) {
          context.addIssue({code: 'custom', path, message: String(message)});
        }
      };
      const {replicas, minReplicas, maxReplicas, fixed} = values;
      const check = (name: string, value: number | null, min: number, max: number): void =>
        add([name], integer(min, max).safeParse(value).error?.issues[0]?.message);
      if (hasReplicas(provider)) {
        check('replicas', replicas, minReplicas ?? 0, maxReplicas ?? MAX_REPLICAS);
        // One limit needs the other.
        if (minReplicas !== null || maxReplicas !== null) {
          check('minReplicas', minReplicas, 0, maxReplicas || MAX_REPLICAS);
          check('maxReplicas', maxReplicas, minReplicas || 1, MAX_REPLICAS);
        }
      }

      const addRows = (name: string, errors?: (KeyValueError | undefined)[]): void =>
        errors?.forEach((error, i) => {
          add([name, i, 'key'], error?.key);
          add([name, i, 'value'], error?.value);
        });
      addRows('labels', labelErrors(values.labels, fixed.restrictedLabels));
      addRows('deploymentLabels', labelErrors(values.deploymentLabels, fixed.restrictedLabels));
      addRows('annotations', annotationErrors(values.annotations, fixed.restrictedAnnotations));
      addRows('deploymentAnnotations', annotationErrors(values.deploymentAnnotations, fixed.restrictedAnnotations));
      addRows('taints', taintErrors(values.taints));
    }) as z.ZodType<NodesValues, NodesValues>;
}

/** Keys follow the rules of labels, values are free except for some characters. */
function annotationErrors(rows: KeyValuePair[], restricted: string[]): (KeyValueError | undefined)[] {
  // The placeholder makes a row without a key an error, as long as it has a value.
  const errors = labelErrors(rows.map(({key, value}) => ({key, value: value && 'x'})));
  return rows.map(({key, value}, i) => ({
    key: restricted.includes(key) ? 'Key is restricted and cannot be used.' : errors?.[i]?.key,
    value: /[()}|[]/.test(value) ? 'Must not contain ( or [ or } or ) or |' : undefined,
  }));
}

function taintErrors(taints: TaintValue[]): (KeyValueError | undefined)[] {
  const errors = labelErrors(taints);
  // A row that was added and not filled in is an error here, because it already has an effect.
  return taints.map(({key}, i) => (key ? errors?.[i] : {key: 'Required'}));
}

/** Source: https://github.com/kubermatic/machine-controller/blob/main/docs/operating-system.md */
export function isSupported(os: OperatingSystem, provider: Provider): boolean {
  const providers: Record<Exclude<OperatingSystem, 'ubuntu'>, Provider[]> = {
    amzn2: ['aws'],
    flatcar: ['anexia', 'aws', 'azure', 'gcp', 'kubevirt', 'openstack', 'vsphere', 'vmwareclouddirector'],
    rhel: ['aws', 'azure', 'kubevirt', 'openstack', 'vsphere'],
    rockylinux: ['aws', 'azure', 'digitalocean', 'hetzner', 'kubevirt', 'openstack', 'vsphere'],
  };
  return os === 'ubuntu' ? provider !== 'anexia' : providers[os].includes(provider);
}

/** What the provider supports, and the administrator and the project allow. */
export function availableSystems(provider: Provider, settings?: GlobalSettings, project?: Project): OperatingSystem[] {
  const allowed = settings?.allowedOperatingSystems;
  const inProject = project?.spec?.allowedOperatingSystems ?? {};
  const isLimited = Object.keys(inProject).length > 0;
  return SYSTEM_KEYS.filter(
    os => isSupported(os, provider) && (!allowed || allowed[os]) && (!isLimited || inProject[os]),
  );
}

export const systemOf = (spec: OperatingSystemSpec = {}): OperatingSystem | undefined =>
  SYSTEM_KEYS.find(os => spec[os]);

export const profileOf = (deployment: NodeDeployment): string | undefined => deployment.annotations?.[PROFILE];

export interface NodeDefaultsInput {
  provider: Provider;
  datacenter?: Datacenter;
  settings: GlobalSettings;
  project?: Project;
  restrictedLabels?: string[];
  deployment?: NodeDeployment;
}

export function nodeDefaults(input: NodeDefaultsInput): NodesValues {
  const {provider, datacenter, settings, project, restrictedLabels = [], deployment} = input;
  const template = deployment?.spec?.template;
  const systems = availableSystems(provider, settings, project);
  const current = systemOf(template?.operatingSystem);
  // Machines on vSphere need a template for their system.
  const templates = provider === 'vsphere' ? Object.keys(datacenter?.spec?.vsphere?.templates ?? {}) : [];
  const preferred = systems.find(os => templates.includes(os)) ?? systems[0] ?? '';
  const os = current ?? preferred;

  const {autoUpdatesEnabled = false, autoUpdatesEnforced = false} = settings.machineDeploymentOptions ?? {};
  const spec = template?.operatingSystem;
  const distUpgradeOnBoot = (os && os !== 'flatcar' && spec?.[os]?.distUpgradeOnBoot) || false;
  const useSaved = !!deployment && !(autoUpdatesEnabled && autoUpdatesEnforced);

  const {hiddenAnnotations = [], protectedAnnotations = []} = settings.annotations ?? {};
  const locked = [...hiddenAnnotations, ...protectedAnnotations];
  const split = (annotations: Record<string, string> = {}): [KeyValuePair[], Record<string, string>] => [
    toPairs(annotations).filter(({key}) => !locked.includes(key) && !INTERNAL_ANNOTATIONS.includes(key)),
    toLabels(toPairs(annotations).filter(({key}) => locked.includes(key) && key !== PROFILE)),
  ];
  const [annotations, lockedAnnotations] = split(template?.annotations);
  const [deploymentAnnotations, lockedDeploymentAnnotations] = split(deployment?.annotations);

  return {
    name: deployment?.name ?? '',
    kubelet: template?.versions?.kubelet ?? '',
    replicas: deployment?.spec?.replicas ?? FIXED_REPLICAS[provider] ?? settings.defaultNodeCount ?? 1,
    minReplicas: deployment?.spec?.minReplicas ?? null,
    maxReplicas: deployment?.spec?.maxReplicas ?? null,
    os,
    upgradeOnBoot: useSaved ? distUpgradeOnBoot : autoUpdatesEnabled,
    disableAutoUpdate: useSaved ? !!spec?.flatcar?.disableAutoUpdate : !autoUpdatesEnabled,
    rhel: {
      user: spec?.rhel?.rhelSubscriptionManagerUser ?? '',
      password: spec?.rhel?.rhelSubscriptionManagerPassword ?? '',
      offlineToken: spec?.rhel?.rhsmOfflineToken ?? '',
    },
    network: {
      cidr: template?.network?.cidr ?? '',
      gateway: template?.network?.gateway ?? '',
      dnsServers: template?.network?.dns?.servers ?? [],
    },
    osp: (deployment && profileOf(deployment)) ?? '',
    labels: toPairs(template?.labels),
    annotations,
    taints: (template?.taints ?? []).map(({key = '', value = '', effect = ''}) => ({key, value, effect})),
    deploymentLabels: toPairs(deployment?.labels),
    deploymentAnnotations,
    cloud:
      PROVIDER_FORMS[provider]?.nodes?.defaults(template?.cloud[provider as keyof NodeCloudSpec]) ??
      ({} as NodesValues['cloud']),
    fixed: {
      os: current ?? '',
      restrictedLabels,
      restrictedAnnotations: [...locked, ...INTERNAL_ANNOTATIONS],
      annotations: lockedAnnotations,
      deploymentAnnotations: lockedDeploymentAnnotations,
    },
  };
}

function toSystemSpec({os, upgradeOnBoot, disableAutoUpdate, rhel}: NodesValues): OperatingSystemSpec {
  if (!os) {
    return {};
  }
  if (os === 'flatcar') {
    return {flatcar: {disableAutoUpdate}};
  }
  return {
    [os]: {
      distUpgradeOnBoot: upgradeOnBoot,
      ...(os === 'rhel' && {
        rhelSubscriptionManagerUser: rhel.user || undefined,
        rhelSubscriptionManagerPassword: rhel.password || undefined,
        rhsmOfflineToken: rhel.offlineToken || undefined,
      }),
    },
  };
}

/** The request for the machines. `cloudSpec` is the part of the cluster at `spec.cloud.<provider>`. */
export function toNodeDeployment(values: NodesValues, provider: Provider, cloudSpec: object): NodeDeployment {
  const {name, kubelet, osp, network, fixed} = values;
  const nodes = PROVIDER_FORMS[provider]?.nodes;
  return {
    name: name || undefined,
    labels: toLabels(values.deploymentLabels),
    annotations: {
      ...fixed.deploymentAnnotations,
      ...toLabels(values.deploymentAnnotations),
      ...(osp && {[PROFILE]: osp}),
    },
    spec: {
      replicas: values.replicas ?? 0,
      dynamicConfig: false,
      // A patch needs null to remove a limit.
      minReplicas: values.minReplicas as number,
      maxReplicas: values.maxReplicas as number,
      template: {
        cloud: nodes ? {[provider]: nodes.toSpec(values.cloud, cloudSpec) as object} : {},
        operatingSystem: toSystemSpec(values),
        // Without a version, which the generated type requires, the API uses the one of the cluster.
        ...((kubelet && {versions: {kubelet}}) as {versions: {kubelet: string}}),
        ...(values.os === 'flatcar' && {
          network: {cidr: network.cidr, gateway: network.gateway, dns: {servers: network.dnsServers}},
        }),
        labels: toLabels(values.labels),
        annotations: {...fixed.annotations, ...toLabels(values.annotations)},
        taints: values.taints,
      },
    },
  };
}

/**
 * What the user has changed, with null for what was removed. Both sides come from the form, so settings that it does not
 * know are not touched.
 */
export function toDeploymentPatch(next: NodeDeployment, old: NodeDeployment): MergePatch<NodeDeployment> {
  const patch = changesOf(next, old) as MergePatch<NodeDeployment>;
  const template = patch.spec?.template;
  if (template?.operatingSystem) {
    // The API replaces the stored operating system with the one of the patch, so it has to be complete.
    template.operatingSystem = replacePatch(next.spec!.template.operatingSystem, old.spec!.template.operatingSystem);
  }
  return patch;
}

const changesOf = (next: object, old: object): object => mergePatchOf(replacePatch(next, old), old);

/** Whether a change replaces the machines. The number of machines and data of the deployment do not. */
export function replacesMachines(next: NodeDeployment, old: NodeDeployment): boolean {
  const template = (deployment: NodeDeployment): object => ({
    ...deployment.spec?.template,
    profile: profileOf(deployment),
  });
  return Object.keys(changesOf(template(next), template(old))).length > 0;
}

export interface Profile {
  name?: string;
  operatingSystem?: string;
  osVersion?: string;
  supportedCloudProviders?: string[];
}

/** Names of the profiles that fit to the machines. */
export function profilesFor(profiles: Profile[], provider: Provider, os: string, imageVersion?: string): string[] {
  // The names that the machine controller uses.
  const names: Partial<Record<Provider, string>> = {gcp: 'gce', vmwareclouddirector: 'vmware-cloud-director'};
  return profiles
    .filter(({operatingSystem, supportedCloudProviders}) => {
      return operatingSystem === os && supportedCloudProviders?.includes(names[provider] ?? provider);
    })
    .filter(({osVersion}) => !imageVersion || !osVersion || osVersion === imageVersion)
    .flatMap(({name}) => name ?? []);
}

/** The profile to select first. An administrator can set one for the datacenter. */
export function defaultProfile(supported: string[], os: string, datacenter?: Datacenter): string {
  const profile = datacenter?.spec?.operatingSystemProfiles?.[os] || `osp-${os}`;
  return supported.includes(profile) ? profile : '';
}
