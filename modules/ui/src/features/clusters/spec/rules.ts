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
import type {
  Cluster,
  Datacenter,
  EventRateLimitConfig,
  GlobalSettings,
  SeedSettings,
  StaticLabel,
} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {toPairs} from '@/lib/labels';
import {
  EVENT_RATE_LIMIT,
  IPV4,
  POD_SECURITY_POLICY,
  hasNodePortRanges,
  nextProxyMode,
  toValues,
  type SpecValues,
} from './values';

/** What administrators allow or enforce for clusters in a datacenter. */
export interface SpecRules {
  dualStack: boolean;
  nodePortRanges: boolean;
  /** Only OpenStack has routers. */
  router: boolean;
  podSecurityPolicyEnforced: boolean;
  eventRateLimit: {enabled: boolean; enforced: boolean; defaults?: EventRateLimitConfig};
  auditEnforced: boolean;
  /** Settings of the datacenter, which clusters cannot change. They are not part of a request. */
  auditWebhookEnforced?: {secret: string; namespace: string; backoff: string};
  auditWebhookHidden: boolean;
  csiDisabled: boolean;
  kubelb: {available: boolean; enforced: boolean; useClass: boolean; gatewayApi: boolean};
  backup: boolean;
  kyverno: boolean;
  dashboard: boolean;
  opa: {enabled: boolean; enforced: boolean};
  mla: boolean;
  logging: {enabled: boolean; enforced: boolean};
  monitoring: {enabled: boolean; enforced: boolean};
  sshKeys: boolean;
  staticLabels: StaticLabel[];
  /** Label keys that KKP uses itself. */
  restrictedLabels: string[];
  hiddenAnnotations: string[];
  protectedAnnotations: string[];
}

interface RulesInput {
  provider?: Provider;
  datacenter?: Datacenter;
  seed?: SeedSettings;
  settings?: GlobalSettings;
  eventRateLimit?: SpecRules['eventRateLimit'];
  isEnterprise: boolean;
  sshKeys: boolean;
  restrictedLabels?: string[];
}

export function toRules(input: RulesInput): SpecRules {
  const {provider, datacenter: {spec: dc = {}, metadata} = {}, seed, settings = {}, isEnterprise} = input;
  const webhook = dc.enforcedAuditWebhookSettings;
  // The generated type lacks this field.
  const {enforced = false, enabled, enableGatewayAPI, ...kubelb} = dc.kubelb ?? {};
  const {opaOptions, mlaOptions, annotations} = settings;
  return {
    dualStack: !!dc.ipv6Enabled,
    nodePortRanges: hasNodePortRanges(provider),
    router: provider === 'openstack',
    podSecurityPolicyEnforced: !!dc.enforcePodSecurityPolicy,
    eventRateLimit: input.eventRateLimit ?? {enabled: false, enforced: false},
    auditEnforced: !!dc.enforceAuditLogging,
    auditWebhookEnforced: webhook && {
      secret: webhook.auditWebhookConfig?.name ?? '',
      namespace: webhook.auditWebhookConfig?.namespace ?? '',
      backoff: webhook.auditWebhookInitialBackoff ?? '',
    },
    auditWebhookHidden: !!settings.disabledAuditWebhookBackendDCs?.includes(metadata?.name ?? ''),
    csiDisabled: !!dc.disableCsiDriver,
    kubelb: {
      available: isEnterprise && (enforced || (enabled ?? !!seed?.kubelb?.enableForAllDatacenters)),
      enforced: isEnterprise && enforced,
      useClass: !!(kubelb as {useLoadBalancerClass?: boolean}).useLoadBalancerClass,
      gatewayApi: !!enableGatewayAPI,
    },
    backup: isEnterprise && !!settings.enableClusterBackups,
    kyverno: isEnterprise,
    dashboard: !!settings.enableDashboard,
    opa: {enabled: !!opaOptions?.enabled, enforced: !!opaOptions?.enforced},
    mla: !!seed?.mla?.user_cluster_mla_enabled,
    logging: {enabled: !!mlaOptions?.loggingEnabled, enforced: !!mlaOptions?.loggingEnforced},
    monitoring: {enabled: !!mlaOptions?.monitoringEnabled, enforced: !!mlaOptions?.monitoringEnforced},
    sshKeys: input.sshKeys,
    staticLabels: settings.staticLabels ?? [],
    restrictedLabels: input.restrictedLabels ?? [],
    hiddenAnnotations: annotations?.hiddenAnnotations ?? [],
    protectedAnnotations: annotations?.protectedAnnotations ?? [],
  };
}

/** Without the choices of the administrators for new clusters. In a cluster template they were made already. */
export function templateRules(rules: SpecRules): SpecRules {
  return {
    ...rules,
    eventRateLimit: {enabled: false, enforced: false},
    opa: {enabled: false, enforced: false},
    logging: {enabled: false, enforced: false},
    monitoring: {enabled: false, enforced: false},
  };
}

const choose = ({enabled, enforced}: {enabled: boolean; enforced: boolean}, own?: boolean): boolean =>
  enforced ? enabled : (own ?? enabled);

/** The first values for a new cluster: the defaults in `base`, and what the administrators have chosen. */
export function applyRules(base: Cluster, rules: SpecRules, provider?: Provider): SpecValues {
  const values = toValues(base, provider, [...rules.hiddenAnnotations, ...rules.protectedAnnotations]);
  const {eventRateLimit, kubelb} = rules;
  const {opaIntegration, mla, kubelb: ownKubelb} = base.spec ?? {};
  const plugins = [
    ...values.admissionPlugins,
    ...(rules.podSecurityPolicyEnforced ? [POD_SECURITY_POLICY] : []),
    ...(eventRateLimit.enabled ? [EVENT_RATE_LIMIT] : []),
  ];
  const labels = rules.staticLabels
    .filter(label => label.default || label.protected)
    .toSorted((a, b) => Number(!!b.protected) - Number(!!a.protected))
    .map(({key = '', values = []}) => [key, values[0] ?? '']);
  const next = {
    ...values,
    labels: values.labels.length ? values.labels : toPairs(Object.fromEntries(labels) as Record<string, string>),
    ipFamily: rules.dualStack ? values.ipFamily : IPV4,
    admissionPlugins: [...new Set(plugins)],
    eventRateLimits: (eventRateLimit.enabled && eventRateLimit.defaults) || values.eventRateLimits,
    auditLogging: values.auditLogging || rules.auditEnforced,
    auditWebhook: values.auditWebhook && !rules.auditWebhookHidden && !rules.auditWebhookEnforced,
    backup: values.backup && rules.backup,
    disableCsi: values.disableCsi || rules.csiDisabled,
    kubelb: kubelb.available && (values.kubelb || kubelb.enforced),
    kubelbClass: ownKubelb?.useLoadBalancerClass ?? kubelb.useClass,
    kubelbGatewayApi: ownKubelb?.enableGatewayAPI ?? kubelb.gatewayApi,
    dashboard: rules.dashboard && values.dashboard,
    opa: choose(rules.opa, opaIntegration?.enabled),
    kyverno: rules.kyverno && values.kyverno,
    logging: choose(rules.logging, mla?.loggingEnabled),
    monitoring: choose(rules.monitoring, mla?.monitoringEnabled),
    sshKeyAgent: rules.sshKeys && values.sshKeyAgent,
  };
  return {...next, proxyMode: nextProxyMode(next, false)};
}
