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
import type {KeyValuePair} from '@kubermatic/ui-kit';
import {z} from 'zod';
import type {Cluster, ClusterSpec, CloudSpec, EventRateLimitConfig, NetworkRanges} from '@/api/generated';
import {fromYaml, toYaml} from '@/components/yaml-field';
import type {Provider} from '@/lib/clusters';
import {labelErrors, toLabels, toPairs} from '@/lib/labels';
import {compareVersions} from '@/lib/versions';
import {displayName, required} from '@/lib/validation';

// The settings of a cluster that do not depend on its provider. The wizard and the dialog to edit a cluster share them.
// The fields expect them in a form at `cluster`.

export type Cni = 'cilium' | 'canal' | 'none';
export const IPV4 = 'IPv4';
export const DUAL_STACK = 'IPv4+IPv6';
export const LOAD_BALANCER = 'LoadBalancer';
const TUNNELING = 'Tunneling';
export const EXPOSE_STRATEGIES = [LOAD_BALANCER, 'NodePort', TUNNELING];

export const POD_SECURITY_POLICY = 'PodSecurityPolicy';
export const POD_NODE_SELECTOR = 'PodNodeSelector';
export const EVENT_RATE_LIMIT = 'EventRateLimit';
export const ADMISSION_PLUGINS = [POD_SECURITY_POLICY, POD_NODE_SELECTOR, EVENT_RATE_LIMIT];
/** The key of a pod node selector for namespaces without an own one. */
export const DEFAULT_NODE_SELECTOR = 'clusterDefaultNodeSelector';

export const LIMIT_TYPES = [
  ['namespace', 'Namespace'],
  ['server', 'Server'],
  ['user', 'User'],
  ['sourceAndObject', 'SourceAndObject'],
] as const;
export const NEW_LIMIT = {qps: 50, burst: 100, cacheSize: 4096};

/** The values for the CNI, as JSON. The API uses and removes them when it creates the cluster. */
export const CNI_VALUES = 'kubermatic.io/initial-cni-values-request';
export const SKIP_ROUTER = 'reconciliation.kubermatic.k8c.io/skip-router';
const INTERNAL_ANNOTATIONS = [CNI_VALUES, SKIP_ROUTER];

const NODE_PORT_PROVIDERS: Provider[] = ['aws', 'azure', 'gcp', 'openstack'];
export const hasNodePortRanges = (provider?: Provider): boolean => !!provider && NODE_PORT_PROVIDERS.includes(provider);

export interface SpecValues {
  name: string;
  labels: KeyValuePair[];
  annotations: KeyValuePair[];
  /** Hidden and protected annotations. They stay as they are. */
  lockedAnnotations: Record<string, string>;

  version: string;
  cni: Cni;
  cniVersion: string;
  /** YAML. Empty as long as the user does not change the default values. */
  cniValues: string;
  ipFamily: string;
  proxyMode: string;
  exposeStrategy: string;
  apiServerRanges: string[];
  nodePortRanges: string[];
  podsV4: string;
  podsV6: string;
  servicesV4: string;
  servicesV6: string;
  maskV4: number | null;
  maskV6: number | null;
  dnsCache: boolean;
  konnectivity: boolean;
  httpProxy: string;
  noProxy: string[];

  admissionPlugins: string[];
  /** Label selector by namespace. */
  podNodeSelectors: KeyValuePair[];
  eventRateLimits: EventRateLimitConfig;

  auditLogging: boolean;
  /** Empty for a custom policy. */
  auditPolicy: string;
  auditWebhook: boolean;
  webhookSecret: string;
  webhookNamespace: string;
  webhookBackoff: string;

  backup: boolean;
  backupLocation: string;
  disableCsi: boolean;
  encryption: boolean;
  encryptionKey: string;
  kubelb: boolean;
  kubelbClass: boolean;
  kubelbGatewayApi: boolean;
  dashboard: boolean;
  opa: boolean;
  kyverno: boolean;
  logging: boolean;
  monitoring: boolean;
  sshKeyAgent: boolean;
  skipRouter: boolean;
}

const blockOf = (ranges: NetworkRanges | undefined, isV6: boolean): string =>
  ranges?.cidrBlocks?.find(block => block.includes(':') === isV6) ?? '';

/** The generated type of a version is an object, but the API sends a text. */
export const versionOf = (cluster: Cluster): string =>
  ((cluster.spec?.version as string | undefined) ?? '').replace(/^v/, '');

/** The values of a cluster. `locked` are the annotations that users must not change. */
export function toValues(cluster: Cluster, provider?: Provider, locked: readonly string[] = []): SpecValues {
  const spec = cluster.spec ?? {};
  const {clusterNetwork: network = {}, auditLogging, kubelb} = spec;
  const annotations = cluster.annotations ?? {};
  const webhook = auditLogging?.webhookBackend;
  const proxy = spec.componentsOverride?.operatingSystemManager?.proxy;
  const cni = (spec.cniPlugin?.type as Cni | undefined) ?? 'cilium';
  // Cilium does not work with edge clusters, but is the default. Its version does not fit to Canal.
  const replaced = provider === 'edge' && cni === 'cilium';
  const values: SpecValues = {
    name: cluster.name ?? '',
    labels: toPairs(cluster.labels),
    annotations: toPairs(annotations).filter(({key}) => !locked.includes(key) && !INTERNAL_ANNOTATIONS.includes(key)),
    lockedAnnotations: toLabels(toPairs(annotations).filter(({key}) => locked.includes(key))),

    version: versionOf(cluster),
    cni: replaced ? 'canal' : cni,
    cniVersion: replaced ? '' : (spec.cniPlugin?.version ?? ''),
    cniValues: annotations[CNI_VALUES] ? toYaml(fromYaml(annotations[CNI_VALUES])) : '',
    ipFamily: network.ipFamily || IPV4,
    proxyMode: network.proxyMode ?? '',
    exposeStrategy: spec.exposeStrategy ?? '',
    apiServerRanges: spec.apiServerAllowedIPRanges?.cidrBlocks ?? [],
    nodePortRanges: cloudOf(cluster, provider).nodePortsAllowedIPRanges?.cidrBlocks ?? [],
    podsV4: blockOf(network.pods, false),
    podsV6: blockOf(network.pods, true),
    servicesV4: blockOf(network.services, false),
    servicesV6: blockOf(network.services, true),
    maskV4: network.nodeCidrMaskSizeIPv4 ?? null,
    maskV6: network.nodeCidrMaskSizeIPv6 ?? null,
    dnsCache: !!network.nodeLocalDNSCacheEnabled,
    konnectivity: network.konnectivityEnabled ?? true,
    httpProxy: proxy?.httpProxy ?? '',
    noProxy: proxy?.noProxy ? proxy.noProxy.split(',') : [],

    admissionPlugins: spec.admissionPlugins ?? [],
    podNodeSelectors: toPairs(spec.podNodeSelectorAdmissionPluginConfig),
    eventRateLimits: spec.eventRateLimitConfig ?? {},

    auditLogging: !!auditLogging?.enabled,
    auditPolicy: auditLogging?.policyPreset ?? '',
    auditWebhook: !!webhook,
    webhookSecret: webhook?.auditWebhookConfig?.name ?? '',
    webhookNamespace: webhook?.auditWebhookConfig?.namespace ?? '',
    webhookBackoff: webhook?.auditWebhookInitialBackoff ?? '',

    backup: !!spec.backupConfig,
    backupLocation: spec.backupConfig?.backupStorageLocation?.name ?? '',
    disableCsi: !!spec.disableCsiDriver,
    encryption: !!spec.encryptionConfiguration?.enabled,
    encryptionKey: '',
    kubelb: !!kubelb?.enabled,
    kubelbClass: !!kubelb?.useLoadBalancerClass,
    kubelbGatewayApi: !!kubelb?.enableGatewayAPI,
    dashboard: spec.kubernetesDashboard?.enabled ?? true,
    opa: !!spec.opaIntegration?.enabled,
    kyverno: !!spec.kyverno?.enabled,
    logging: !!spec.mla?.loggingEnabled,
    monitoring: !!spec.mla?.monitoringEnabled,
    sshKeyAgent: !!spec.enableUserSSHKeyAgent,
    skipRouter: annotations[SKIP_ROUTER] === 'true',
  };
  return {...values, proxyMode: nextProxyMode(values, false)};
}

// Most providers do not have the setting.
const cloudOf = (cluster: Cluster, provider?: Provider): {nodePortsAllowedIPRanges?: NetworkRanges} =>
  (cluster.spec?.cloud?.[provider as keyof CloudSpec] as object | undefined) ?? {};

const OTHER_PROXY_MODES = ['ipvs', 'iptables', 'nftables'];

/** Modes of kube-proxy that work with the CNI. */
export function proxyModes({cni, konnectivity}: Pick<SpecValues, 'cni' | 'konnectivity'>): string[] {
  if (cni === 'cilium') {
    return konnectivity ? ['iptables', 'ebpf', 'nftables'] : ['iptables', 'nftables'];
  }
  return cni === 'none' ? [...OTHER_PROXY_MODES, 'ebpf'] : OTHER_PROXY_MODES;
}

/** The proxy mode after a change of the CNI or the version. `chosen` tells that the user has selected one. */
export function nextProxyMode(
  values: Pick<SpecValues, 'cni' | 'konnectivity' | 'proxyMode' | 'version'>,
  chosen: boolean,
): string {
  const {cni, konnectivity, proxyMode, version} = values;
  const isPossible = proxyModes(values).includes(proxyMode);
  if (cni === 'cilium') {
    return isPossible ? proxyMode : konnectivity ? 'ebpf' : 'iptables';
  }
  if (isPossible && chosen) {
    return proxyMode;
  }
  return compareVersions(version, '1.35.0') >= 0 ? 'nftables' : 'ipvs';
}

/** Versions of the CNI to choose from, the oldest first. */
export const cniVersions = (versions: string[] = [], {cni, ipFamily}: Pick<SpecValues, 'cni' | 'ipFamily'>): string[] =>
  versions
    .filter(version => cni !== 'canal' || ipFamily !== DUAL_STACK || compareVersions(version, '3.22.0') >= 0)
    .toSorted(compareVersions);

export const canEditCniValues = ({cni, cniVersion}: Pick<SpecValues, 'cni' | 'cniVersion'>): boolean =>
  cni === 'cilium' && !!cniVersion && compareVersions(cniVersion, '1.13.0') >= 0;

/** The labels that pods need when their namespace has no selector of its own. The cluster gets the same labels. */
export function defaultNodeSelector(values: SpecValues): Record<string, string> {
  if (!values.admissionPlugins.includes(POD_NODE_SELECTOR)) {
    return {};
  }
  const selector = values.podNodeSelectors.find(({key}) => key === DEFAULT_NODE_SELECTOR)?.value ?? '';
  // Like Kubernetes, which reads "a=b, c=d" as two labels.
  const pairs = selector.split(',').map(pair => pair.split('=').map(part => part.trim()));
  return Object.fromEntries(pairs.flatMap(([key, value]) => (key && value ? [[key, value]] : [])));
}

const ranges = (...blocks: string[]): NetworkRanges => ({cidrBlocks: blocks.filter(Boolean)});

/**
 * Puts the values into a cluster. What the form does not know stays as it is in `base`, for example defaults that the
 * administrators have set for new clusters.
 */
export function toCluster(values: SpecValues, base: Cluster = {}): Cluster {
  const old = base.spec ?? {};
  const network = old.clusterNetwork;
  const isDualStack = values.ipFamily === DUAL_STACK;
  const has = (plugin: string): boolean => values.admissionPlugins.includes(plugin);
  const {httpProxy, noProxy} = values;

  return {
    ...base,
    name: values.name,
    labels: {...toLabels(values.labels), ...defaultNodeSelector(values)},
    annotations: {
      ...values.lockedAnnotations,
      ...toLabels(values.annotations),
      ...(values.cniValues &&
        canEditCniValues(values) && {[CNI_VALUES]: JSON.stringify(fromYaml(values.cniValues) ?? {})}),
      // Only OpenStack has this setting.
      ...((values.skipRouter || base.annotations?.[SKIP_ROUTER]) && {[SKIP_ROUTER]: String(values.skipRouter)}),
    },
    spec: {
      ...old,
      // The API sends and expects a text.
      version: values.version as ClusterSpec['version'],
      containerRuntime: old.containerRuntime || 'containerd',
      cniPlugin: values.cni === 'none' ? {type: 'none', version: ''} : {type: values.cni, version: values.cniVersion},
      exposeStrategy: values.exposeStrategy,
      apiServerAllowedIPRanges:
        values.exposeStrategy === LOAD_BALANCER ? {cidrBlocks: values.apiServerRanges} : undefined,
      clusterNetwork: {
        ...network,
        ipFamily: values.ipFamily,
        proxyMode: values.proxyMode,
        pods: ranges(values.podsV4, isDualStack ? values.podsV6 : ''),
        services: ranges(values.servicesV4, isDualStack ? values.servicesV6 : ''),
        nodeCidrMaskSizeIPv4: values.maskV4 ?? undefined,
        nodeCidrMaskSizeIPv6: (isDualStack && values.maskV6) || undefined,
        nodeLocalDNSCacheEnabled: values.dnsCache,
        konnectivityEnabled: values.konnectivity,
        tunnelingAgentIP: values.exposeStrategy === TUNNELING ? network?.tunnelingAgentIP : undefined,
      },
      componentsOverride:
        httpProxy || noProxy.length
          ? {
              operatingSystemManager: {
                proxy: {httpProxy: httpProxy || undefined, noProxy: noProxy.join(',') || undefined},
              },
            }
          : undefined,

      admissionPlugins: values.admissionPlugins,
      podNodeSelectorAdmissionPluginConfig: has(POD_NODE_SELECTOR) ? toLabels(values.podNodeSelectors) : undefined,
      useEventRateLimitAdmissionPlugin: has(EVENT_RATE_LIMIT),
      eventRateLimitConfig: has(EVENT_RATE_LIMIT) ? values.eventRateLimits : undefined,

      auditLogging: {
        ...old.auditLogging,
        enabled: values.auditLogging,
        policyPreset: values.auditLogging ? values.auditPolicy : '',
        webhookBackend:
          values.auditLogging && values.auditWebhook
            ? {
                auditWebhookConfig: {name: values.webhookSecret, namespace: values.webhookNamespace},
                auditWebhookInitialBackoff: values.webhookBackoff,
              }
            : undefined,
      },
      backupConfig: values.backup ? {backupStorageLocation: {name: values.backupLocation}} : undefined,
      disableCsiDriver: values.disableCsi,
      encryptionConfiguration: values.encryption ? {...old.encryptionConfiguration, enabled: true} : undefined,
      kubelb: {
        ...old.kubelb,
        enabled: values.kubelb,
        useLoadBalancerClass: values.kubelb && values.kubelbClass,
        enableGatewayAPI: values.kubelb && values.kubelbGatewayApi,
      },
      kubernetesDashboard: {enabled: values.dashboard},
      opaIntegration: {...old.opaIntegration, enabled: values.opa},
      kyverno: {...old.kyverno, enabled: values.kyverno},
      mla: {...old.mla, loggingEnabled: values.logging, monitoringEnabled: values.monitoring},
      enableUserSSHKeyAgent: values.sshKeyAgent,
    },
  };
}

const PROXY_URL = /^https?:\/\/([^\s/@:]+(:[^\s/@]*)?@)?[\w.-]+(:\d{1,5})?(\/[^\s]*)?$/i;
const NO_PROXY = /^\.?[a-zA-Z0-9._:-]+(\/\d{1,3})?$/;
const cidrV4 = z.cidrv4();
const cidrV6 = z.cidrv6();
const isCidr = (text: string): boolean => cidrV4.safeParse(text).success || cidrV6.safeParse(text).success;
const isEncryptionKey = (key: string): boolean => /^[A-Za-z0-9+/]{43}=$/.test(key);

interface SchemaOptions {
  minNameLength: number;
  /** Labels that KKP uses itself. */
  restrictedLabels?: readonly string[];
  /** Annotations that users must not set. */
  restrictedAnnotations?: readonly string[];
  /** The cluster is encrypted already, so the key can stay as it is. */
  hasEncryptionKey?: boolean;
}

/** Checks everything that is visible, and nothing else, so that there are no errors that the user cannot see. */
export function specSchema(options: SchemaOptions): z.ZodType<SpecValues, SpecValues> {
  return z.custom<SpecValues>().superRefine((values, context) => {
    const add = (field: keyof SpecValues, message: string): void =>
      context.addIssue({code: 'custom', path: [field], message});
    const check = (field: keyof SpecValues, isValid: boolean, message: string): void => {
      if (!isValid) {
        add(field, message);
      }
    };
    const need = (...fields: (keyof SpecValues)[]): void =>
      fields.forEach(field => check(field, !!values[field], 'Required'));

    const name = displayName
      .min(options.minNameLength, `Name must be at least ${options.minNameLength} characters.`)
      .safeParse(values.name);
    if (name.error) {
      // The first message is the one to show.
      add('name', name.error.issues[0]!.message);
    }
    need('version');
    if (values.cni !== 'none') {
      need('cniVersion');
    }

    const isDualStack = values.ipFamily === DUAL_STACK;
    const checkBlocks = (v4: 'podsV4' | 'servicesV4', v6: 'podsV6' | 'servicesV6'): void => {
      const v4Text = 'Invalid pattern. Use CIDR notation, i.e. 192.168.1.0/24.';
      check(v4, !values[v4] || cidrV4.safeParse(values[v4]).success, v4Text);
      if (isDualStack) {
        const v6Text = 'Invalid pattern. Use CIDR notation, i.e. 2002::1234:abcd:ffff:c0a8:101/64.';
        check(v6, !values[v6] || cidrV6.safeParse(values[v6]).success, v6Text);
        check(v4, !!values[v4] || !values[v6], 'Required');
        check(v6, !!values[v6] || !values[v4], 'Required');
      }
    };
    checkBlocks('podsV4', 'podsV6');
    checkBlocks('servicesV4', 'servicesV6');
    const checkMask = (field: 'maskV4' | 'maskV6', max: number): void => {
      const mask = values[field];
      check(field, mask === null || (mask >= 1 && mask <= max), `Enter a number from 1 to ${max}.`);
    };
    checkMask('maskV4', 32);
    if (isDualStack) {
      checkMask('maskV6', 128);
    }
    const RANGE = 'Input has to be a valid IPv4 or IPv6 CIDR';
    check('apiServerRanges', values.exposeStrategy !== LOAD_BALANCER || values.apiServerRanges.every(isCidr), RANGE);
    check('nodePortRanges', values.nodePortRanges.every(isCidr), RANGE);
    check(
      'httpProxy',
      !values.httpProxy || PROXY_URL.test(values.httpProxy),
      'Must be a valid http:// or https:// URL.',
    );
    check(
      'noProxy',
      values.noProxy.every(entry => NO_PROXY.test(entry)),
      'Each entry must be a host, .domain, IP or CIDR',
    );

    if (values.admissionPlugins.includes(EVENT_RATE_LIMIT)) {
      const limits = Object.values(values.eventRateLimits).filter(Boolean);
      check('eventRateLimits', limits.length > 0, 'At least one limit is required.');
      check(
        'eventRateLimits',
        limits.every(({qps, burst, cacheSize}) => [qps, burst, cacheSize].every(limit => !!limit && limit >= 1)),
        'Every limit needs a number of at least 1.',
      );
    }
    if (values.auditLogging && values.auditWebhook) {
      need('webhookSecret', 'webhookNamespace');
    }
    if (values.backup) {
      need('backupLocation');
    }
    if (values.encryption && (values.encryptionKey || !options.hasEncryptionKey)) {
      const key = required.refine(isEncryptionKey, 'Invalid base64 format').safeParse(values.encryptionKey);
      if (key.error) {
        add('encryptionKey', key.error.issues[0]!.message);
      }
    }
    check('labels', !labelErrors(values.labels, options.restrictedLabels), 'Check the labels.');
    check(
      'annotations',
      !annotationErrors(values.annotations, options.restrictedAnnotations),
      'Check the annotations.',
    );
  }) as z.ZodType<SpecValues, SpecValues>;
}

/** Keys follow the rules of labels, values are free except for some characters. */
export function annotationErrors(
  pairs: readonly KeyValuePair[],
  restricted: readonly string[] = [],
): ReturnType<typeof labelErrors> {
  // The placeholder makes a row without a key an error, as long as it has a value.
  const keys = labelErrors(pairs.map(({key, value}) => ({key, value: value && 'x'})));
  const errors = pairs.map(({key, value}, i) => {
    const error = {
      key:
        restricted.includes(key) || INTERNAL_ANNOTATIONS.includes(key)
          ? 'Key is restricted and cannot be used.'
          : keys?.[i]?.key,
      value: /[()}|[]/.test(value) ? 'Must not contain ( or [ or } or ) or |' : undefined,
    };
    return error.key || error.value ? error : undefined;
  });
  return errors.some(Boolean) ? errors : undefined;
}
