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

import type {Cluster, EventRateLimitConfig} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {toLabels} from '@/lib/labels';
import type {MergePatch} from '@/lib/merge-patch';
import {pluginsOf} from '../admission-plugins';
import type {SpecRules} from '../../spec/rules';
import {
  defaultNodeSelector,
  EVENT_RATE_LIMIT,
  IPV4,
  LIMIT_TYPES,
  LOAD_BALANCER,
  POD_NODE_SELECTOR,
  POD_SECURITY_POLICY,
  SKIP_ROUTER,
  toValues,
  type SpecValues,
} from '../../spec/values';

const ENCRYPTION_KEY = 'kubermatic.io/encryption-key';

/** Labels of the project, which clusters cannot change. */
export const inheritedLabels = ({labels = {}, inheritedLabels = {}}: Cluster): Record<string, string> =>
  Object.fromEntries(Object.entries(labels).filter(([key]) => key in inheritedLabels));

/** The values of a cluster, together with what administrators enforce. */
export function toEditValues(cluster: Cluster, rules: SpecRules, provider?: Provider): SpecValues {
  const {spec = {}} = cluster;
  const plugins = pluginsOf(spec);
  const values: SpecValues = {
    ...toValues(cluster, provider, [...rules.hiddenAnnotations, ...rules.protectedAnnotations]),
    // These cannot change after the creation. Without them, the form does not check fields that it does not show.
    cni: 'none',
    cniVersion: '',
    ipFamily: IPV4,
    podsV4: '',
    podsV6: '',
    servicesV4: '',
    servicesV6: '',
    maskV4: null,
    maskV6: null,
    // For new clusters these are on by default.
    dashboard: !!spec.kubernetesDashboard?.enabled,
    konnectivity: !!spec.clusterNetwork?.konnectivityEnabled,
    admissionPlugins:
      rules.podSecurityPolicyEnforced && !plugins.includes(POD_SECURITY_POLICY)
        ? [...plugins, POD_SECURITY_POLICY]
        : plugins,
  };
  // The label of the default node selector follows the selector.
  const [selectorKey] = defaultNodeSelector(values) ?? [];
  const inherited = inheritedLabels(cluster);
  return {
    ...values,
    labels: values.labels.filter(({key}) => key !== selectorKey && !(key in inherited)),
    auditLogging: values.auditLogging || rules.auditEnforced,
    auditWebhook: values.auditWebhook && !rules.auditWebhookEnforced,
    disableCsi: values.disableCsi || rules.csiDisabled,
    kubelb: values.kubelb || rules.kubelb.enforced,
    opa: values.opa || (rules.opa.enforced && rules.opa.enabled),
  };
}

/** A merge patch only removes a key when its value is null. */
function patchPairs(next: Record<string, string>, old: Record<string, string> = {}): Record<string, string | null> {
  const removed = Object.keys(old).filter(key => !(key in next));
  return {...next, ...Object.fromEntries(removed.map(key => [key, null]))};
}

const patchLimits = (limits: EventRateLimitConfig): MergePatch<EventRateLimitConfig> =>
  Object.fromEntries(LIMIT_TYPES.map(([type]) => [type, limits[type] ?? null]));

interface PatchContext {
  cluster: Cluster;
  rules: SpecRules;
  provider?: Provider;
  isEnterprise: boolean;
}

/** The change of a cluster, from the values of the form. */
export function editPatch(values: SpecValues, context: PatchContext): MergePatch<Cluster> {
  const {cluster, rules, provider, isEnterprise} = context;
  const {spec = {}} = cluster;
  const has = (plugin: string): boolean => values.admissionPlugins.includes(plugin);
  const selector = defaultNodeSelector(values);
  const {annotations: ownAnnotations} = toValues(cluster, provider, [
    ...rules.hiddenAnnotations,
    ...rules.protectedAnnotations,
  ]);

  const wasEncrypted = !!spec.encryptionConfiguration?.enabled;
  const encryption = values.encryption === wasEncrypted ? spec.encryptionConfiguration : {enabled: values.encryption};

  return {
    name: values.name,
    labels: patchPairs(
      {
        ...inheritedLabels(cluster),
        ...toLabels(values.labels),
        ...(selector && {[selector[0]]: selector[1]}),
      },
      cluster.labels,
    ),
    annotations: {
      ...values.lockedAnnotations,
      ...patchPairs(toLabels(values.annotations), toLabels(ownAnnotations)),
      ...(rules.router && {[SKIP_ROUTER]: String(values.skipRouter)}),
      // The API stores the key as a secret and removes the annotation.
      ...(values.encryption && !wasEncrypted && {[ENCRYPTION_KEY]: values.encryptionKey}),
    },
    spec: {
      cloud:
        provider && rules.nodePortRanges
          ? {[provider]: {nodePortsAllowedIPRanges: {cidrBlocks: values.nodePortRanges}}}
          : {},
      ...(values.exposeStrategy === LOAD_BALANCER && {
        apiServerAllowedIPRanges: {cidrBlocks: values.apiServerRanges},
      }),
      clusterNetwork: {konnectivityEnabled: values.konnectivity},
      // Empty texts let the cluster use the proxy of the datacenter again.
      componentsOverride: {
        operatingSystemManager: {proxy: {httpProxy: values.httpProxy, noProxy: values.noProxy.join(',')}},
      },
      containerRuntime: spec.containerRuntime || 'containerd',

      admissionPlugins: values.admissionPlugins,
      // The list replaces these old flags.
      usePodNodeSelectorAdmissionPlugin: null,
      usePodSecurityPolicyAdmissionPlugin: null,
      useEventRateLimitAdmissionPlugin: has(EVENT_RATE_LIMIT),
      podNodeSelectorAdmissionPluginConfig: has(POD_NODE_SELECTOR)
        ? patchPairs(toLabels(values.podNodeSelectors), spec.podNodeSelectorAdmissionPluginConfig)
        : null,
      eventRateLimitConfig: has(EVENT_RATE_LIMIT) ? patchLimits(values.eventRateLimits) : null,

      auditLogging: {
        enabled: values.auditLogging,
        policyPreset: values.auditPolicy,
        webhookBackend:
          values.auditLogging && values.auditWebhook
            ? {
                auditWebhookConfig: {name: values.webhookSecret, namespace: values.webhookNamespace},
                auditWebhookInitialBackoff: values.webhookBackoff,
              }
            : null,
      },
      ...(isEnterprise && {
        backupConfig: values.backup ? {backupStorageLocation: {name: values.backupLocation}} : null,
      }),
      disableCsiDriver: values.disableCsi,
      ...(encryption && {encryptionConfiguration: encryption}),
      kubelb: {
        enabled: values.kubelb,
        useLoadBalancerClass: values.kubelb && values.kubelbClass,
        enableGatewayAPI: values.kubelb && values.kubelbGatewayApi,
      },
      kubernetesDashboard: {enabled: values.dashboard},
      opaIntegration: {enabled: values.opa},
      kyverno: {enabled: values.kyverno},
      mla: {loggingEnabled: values.logging, monitoringEnabled: values.monitoring},
    },
  };
}
