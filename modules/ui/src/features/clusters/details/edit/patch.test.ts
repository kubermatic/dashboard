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

import {expect, it} from 'vitest';
import type {Cluster} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {toRules} from '../../spec/rules';
import type {SpecValues} from '../../spec/values';
import aws from '@/test/recordings/edit-aws-full.json';
import hetzner from '@/test/recordings/edit-hetzner-plain.json';
import openstack from '@/test/recordings/edit-openstack-full.json';
import {editPatch, toEditValues} from './patch';

const CLUSTER: Cluster = {
  name: 'web',
  labels: {team: 'shop', project: 'p', disk: 'ssd'},
  inheritedLabels: {project: 'p'},
  annotations: {note: 'x', hidden: 'h'},
  spec: {
    exposeStrategy: 'LoadBalancer',
    admissionPlugins: ['PodNodeSelector'],
    podNodeSelectorAdmissionPluginConfig: {clusterDefaultNodeSelector: 'disk=ssd', other: 'a=b'},
    clusterNetwork: {konnectivityEnabled: true},
  },
};

interface Options {
  cluster?: Cluster;
  provider?: Provider;
  input?: Partial<Parameters<typeof toRules>[0]>;
}

function patchOf(change: Partial<SpecValues> = {}, options: Options = {}) {
  const {cluster = CLUSTER, provider = 'hetzner', input} = options;
  const rules = toRules({
    provider,
    settings: {annotations: {hiddenAnnotations: ['hidden']}},
    isEnterprise: true,
    sshKeys: true,
    ...input,
  });
  return editPatch(
    {...toEditValues(cluster, rules, provider), ...change},
    {cluster, rules, provider, isEnterprise: true},
  );
}

it('sends all settings without a change', () => {
  expect(patchOf()).toEqual({
    name: 'web',
    labels: {team: 'shop', project: 'p', disk: 'ssd'},
    annotations: {note: 'x', hidden: 'h'},
    spec: {
      cloud: {},
      apiServerAllowedIPRanges: {cidrBlocks: []},
      clusterNetwork: {konnectivityEnabled: true},
      componentsOverride: {operatingSystemManager: {proxy: {httpProxy: '', noProxy: ''}}},
      containerRuntime: 'containerd',
      admissionPlugins: ['PodNodeSelector'],
      usePodNodeSelectorAdmissionPlugin: null,
      usePodSecurityPolicyAdmissionPlugin: null,
      useEventRateLimitAdmissionPlugin: false,
      podNodeSelectorAdmissionPluginConfig: {clusterDefaultNodeSelector: 'disk=ssd', other: 'a=b'},
      eventRateLimitConfig: null,
      auditLogging: {enabled: false, policyPreset: '', webhookBackend: null},
      backupConfig: null,
      disableCsiDriver: false,
      kubelb: {enabled: false, useLoadBalancerClass: false, enableGatewayAPI: false},
      kubernetesDashboard: {enabled: false},
      opaIntegration: {enabled: false},
      kyverno: {enabled: false},
      mla: {loggingEnabled: false, monitoringEnabled: false},
    },
  });
});

it('removes what the user has removed', () => {
  const patch = patchOf({labels: [], annotations: [], admissionPlugins: []});
  expect(patch).toMatchObject({
    // The label of the node selector goes together with the plugin, the one of the project stays.
    labels: {team: null, project: 'p', disk: null},
    annotations: {note: null, hidden: 'h'},
    spec: {podNodeSelectorAdmissionPluginConfig: null},
  });
  expect(patchOf({podNodeSelectors: [{key: 'clusterDefaultNodeSelector', value: 'zone=1'}]})).toMatchObject({
    labels: {team: 'shop', disk: null, zone: '1'},
    spec: {podNodeSelectorAdmissionPluginConfig: {clusterDefaultNodeSelector: 'zone=1', other: null}},
  });
  const both = [{key: 'clusterDefaultNodeSelector', value: 'disk=ssd,zone=1'}];
  expect(patchOf({podNodeSelectors: both}).labels).toEqual({team: 'shop', project: 'p', disk: 'ssd', zone: '1'});
});

it('replaces the event rate limits and the old flags', () => {
  const cluster = {...CLUSTER, spec: {useEventRateLimitAdmissionPlugin: true}};
  const limit = {qps: 1, burst: 2, cacheSize: 3};
  expect(patchOf({eventRateLimits: {user: limit}}, {cluster}).spec).toMatchObject({
    admissionPlugins: ['EventRateLimit'],
    useEventRateLimitAdmissionPlugin: true,
    eventRateLimitConfig: {namespace: null, server: null, user: limit, sourceAndObject: null},
  });
});

it('has settings that only some providers know', () => {
  const patch = patchOf({nodePortRanges: ['10.0.0.0/8'], skipRouter: true}, {provider: 'openstack'});
  expect(patch.spec?.cloud).toEqual({openstack: {nodePortsAllowedIPRanges: {cidrBlocks: ['10.0.0.0/8']}}});
  expect(patch.annotations).toMatchObject({'reconciliation.kubermatic.k8c.io/skip-router': 'true'});
});

it('sends the encryption key only when the encryption starts', () => {
  const started = patchOf({encryption: true, encryptionKey: 'k'});
  expect(started.annotations).toMatchObject({'kubermatic.io/encryption-key': 'k'});
  expect(started.spec?.encryptionConfiguration).toEqual({enabled: true});

  const encryptionConfiguration = {enabled: true, resources: ['secrets']};
  const cluster = {...CLUSTER, spec: {encryptionConfiguration}};
  expect(patchOf({}, {cluster}).spec?.encryptionConfiguration).toEqual(encryptionConfiguration);
  expect(patchOf({encryption: false}, {cluster}).spec?.encryptionConfiguration).toEqual({enabled: false});
});

it('applies what administrators enforce', () => {
  const datacenter = {
    spec: {
      enforceAuditLogging: true,
      enforcePodSecurityPolicy: true,
      disableCsiDriver: true,
      kubelb: {enforced: true},
      enforcedAuditWebhookSettings: {auditWebhookConfig: {name: 's', namespace: 'n'}},
    },
  };
  const settings = {opaOptions: {enabled: true, enforced: true}};
  const webhookBackend = {auditWebhookConfig: {name: 'old', namespace: 'old'}};
  const cluster = {...CLUSTER, spec: {auditLogging: {enabled: true, webhookBackend}}};
  expect(patchOf({}, {cluster, input: {datacenter, settings}}).spec).toMatchObject({
    // The settings of the datacenter apply instead of an own webhook.
    auditLogging: {enabled: true, webhookBackend: null},
    admissionPlugins: ['PodSecurityPolicy'],
    disableCsiDriver: true,
    kubelb: {enabled: true},
    opaIntegration: {enabled: true},
  });
});

it.each([
  ['hetzner', hetzner],
  ['openstack', openstack],
  ['aws', aws],
] as const)('sends the same request as the classic UI for %s', (provider, recorded) => {
  const {cluster, datacenter, settings, requests} = recorded;
  const patch = patchOf({name: 'web-2'}, {cluster: cluster as Cluster, provider, input: {datacenter, settings}});
  const {body} = requests[0]!;

  // The classic UI sends null for switches that the cluster does not have. Null and false both mean off.
  const spec: Record<string, unknown> = {
    ...body.spec,
    admissionPlugins: body.spec.admissionPlugins ?? [],
    disableCsiDriver: !!body.spec.disableCsiDriver,
    kubelb: {...body.spec.kubelb, enabled: !!body.spec.kubelb.enabled},
  };
  if (provider === 'hetzner') {
    // It also sends an empty list of addresses to providers without this setting, and leaves out what it has not set.
    Object.assign(spec, {
      cloud: {},
      podNodeSelectorAdmissionPluginConfig: null,
      useEventRateLimitAdmissionPlugin: false,
    });
  }
  expect(patch).toEqual({...body, spec});
});
