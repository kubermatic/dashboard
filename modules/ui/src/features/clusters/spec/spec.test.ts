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
import {describe, expect, it} from 'vitest';
import type {Cluster, Datacenter, GlobalSettings} from '@/api/generated';
import {applyRules, templateRules, toRules} from './rules';
import {
  DUAL_STACK,
  EVENT_RATE_LIMIT,
  NEW_LIMIT,
  POD_NODE_SELECTOR,
  cniVersions,
  nextProxyMode,
  specSchema,
  toCluster,
  toValues,
  type SpecValues,
} from './values';

const valuesOf = (change: Partial<SpecValues> = {}): SpecValues => ({
  ...toValues({name: 'my-cluster'}),
  version: '1.33.4',
  cniVersion: '1.17.7',
  ...change,
});

describe('toCluster', () => {
  it('keeps what the form does not know', () => {
    const base = {
      annotations: {team: 'a', 'example.com/locked': 'x'},
      spec: {
        features: {externalCloudProvider: true},
        auditLogging: {enabled: true, sidecar: {config: {}}},
        clusterNetwork: {dnsDomain: 'cluster.local', tunnelingAgentIP: '100.64.30.10'},
        mla: {loggingEnabled: true, loggingResources: {}},
      },
    } as Cluster;
    const values = toValues(base, 'hetzner', ['example.com/locked']);
    expect(values.annotations).toEqual([{key: 'team', value: 'a'}]);
    const {annotations, spec} = toCluster(values, base);
    expect(annotations).toEqual(base.annotations);
    expect(spec).toMatchObject({
      features: {externalCloudProvider: true},
      auditLogging: {enabled: true, sidecar: {config: {}}},
      clusterNetwork: {dnsDomain: 'cluster.local', tunnelingAgentIP: undefined},
      mla: {loggingEnabled: true, loggingResources: {}, monitoringEnabled: false},
    });
    expect(toCluster({...values, exposeStrategy: 'Tunneling'}, base).spec!.clusterNetwork!.tunnelingAgentIP).toBe(
      '100.64.30.10',
    );
  });

  it('leaves out settings of options that are off', () => {
    const {spec} = toCluster(
      valuesOf({
        auditPolicy: 'minimal',
        auditWebhook: true,
        kubelbClass: true,
        podsV4: '10.0.0.0/16',
        podsV6: 'fd00::/48',
        apiServerRanges: ['10.0.0.0/8'],
        podNodeSelectors: [{key: 'a', value: 'b'}],
        eventRateLimits: {namespace: NEW_LIMIT},
      }),
    );
    expect(spec).toMatchObject({
      auditLogging: {enabled: false, policyPreset: '', webhookBackend: undefined},
      kubelb: {enabled: false, useLoadBalancerClass: false},
      clusterNetwork: {pods: {cidrBlocks: ['10.0.0.0/16']}},
      apiServerAllowedIPRanges: undefined,
      podNodeSelectorAdmissionPluginConfig: undefined,
      useEventRateLimitAdmissionPlugin: false,
      eventRateLimitConfig: undefined,
    });
  });

  it('sends the settings of options that are on', () => {
    const values = valuesOf({
      auditLogging: true,
      auditPolicy: 'minimal',
      auditWebhook: true,
      webhookSecret: 'hook',
      webhookNamespace: 'default',
      ipFamily: DUAL_STACK,
      podsV4: '10.0.0.0/16',
      podsV6: 'fd00::/48',
      maskV6: 64,
      exposeStrategy: 'LoadBalancer',
      apiServerRanges: ['10.0.0.0/8'],
      admissionPlugins: [POD_NODE_SELECTOR, EVENT_RATE_LIMIT],
      podNodeSelectors: [{key: 'clusterDefaultNodeSelector', value: 'disk=ssd'}],
      eventRateLimits: {namespace: NEW_LIMIT},
      httpProxy: 'http://proxy',
      noProxy: ['localhost', '10.0.0.0/8'],
      backup: true,
      backupLocation: 'here',
      cniValues: 'debug: true\n',
      skipRouter: true,
    });
    const {labels, annotations, spec} = toCluster(values);
    expect(labels).toEqual({disk: 'ssd'});
    expect(annotations).toEqual({
      'kubermatic.io/initial-cni-values-request': '{"debug":true}',
      'reconciliation.kubermatic.k8c.io/skip-router': 'true',
    });
    expect(spec).toMatchObject({
      auditLogging: {policyPreset: 'minimal', webhookBackend: {auditWebhookConfig: {name: 'hook'}}},
      clusterNetwork: {pods: {cidrBlocks: ['10.0.0.0/16', 'fd00::/48']}, nodeCidrMaskSizeIPv6: 64},
      apiServerAllowedIPRanges: {cidrBlocks: ['10.0.0.0/8']},
      podNodeSelectorAdmissionPluginConfig: {clusterDefaultNodeSelector: 'disk=ssd'},
      useEventRateLimitAdmissionPlugin: true,
      eventRateLimitConfig: {namespace: NEW_LIMIT},
      componentsOverride: {
        operatingSystemManager: {proxy: {httpProxy: 'http://proxy', noProxy: 'localhost,10.0.0.0/8'}},
      },
      backupConfig: {backupStorageLocation: {name: 'here'}},
    });
    // Older versions of Cilium are not installed as an application.
    expect(toCluster({...values, cniVersion: '1.12.0'}).annotations).not.toHaveProperty(
      'kubermatic.io/initial-cni-values-request',
    );
  });
});

it.each([
  ['a=b', {a: 'b'}],
  ['a=b, c=d', {a: 'b', c: 'd'}],
  ['a=b,c', {a: 'b'}],
  ['', {}],
])('reads the labels of the node selector "%s"', (value, labels) => {
  const podNodeSelectors = [{key: 'clusterDefaultNodeSelector', value}];
  expect(toCluster(valuesOf({admissionPlugins: [POD_NODE_SELECTOR], podNodeSelectors})).labels).toEqual(labels);
});

describe('specSchema', () => {
  const errorsOf = (change: Partial<SpecValues>, options = {}) =>
    Object.fromEntries(
      (specSchema({minNameLength: 5, ...options}).safeParse(valuesOf(change)).error?.issues ?? []).map(issue => [
        issue.path[0],
        issue.message,
      ]),
    );

  it.each<[string, Partial<SpecValues>, string[]]>([
    ['the defaults', {}, []],
    ['a short name', {name: 'abc'}, ['name']],
    ['missing versions', {version: '', cniVersion: ''}, ['version', 'cniVersion']],
    ['no CNI', {cni: 'none', cniVersion: ''}, []],
    ['wrong networks', {podsV4: '10.0.0.0', servicesV4: '10.0.0.0/33', maskV4: 40}, ['podsV4', 'servicesV4', 'maskV4']],
    ['hidden networks', {podsV6: 'x', maskV6: 200, apiServerRanges: ['x']}, []],
    ['a missing network for IPv6', {ipFamily: DUAL_STACK, podsV4: '10.0.0.0/16'}, ['podsV6']],
    ['wrong networks for IPv6', {ipFamily: DUAL_STACK, podsV6: 'x', maskV6: 200}, ['podsV6', 'podsV4', 'maskV6']],
    ['wrong ranges', {exposeStrategy: 'LoadBalancer', apiServerRanges: ['::/0', 'x']}, ['apiServerRanges']],
    ['wrong proxies', {httpProxy: 'proxy:80', noProxy: ['a b']}, ['httpProxy', 'noProxy']],
    ['a rate limit without limits', {admissionPlugins: [EVENT_RATE_LIMIT]}, ['eventRateLimits']],
    [
      'an audit webhook without a secret',
      {auditLogging: true, auditWebhook: true},
      ['webhookSecret', 'webhookNamespace'],
    ],
    ['a backup without a location', {backup: true}, ['backupLocation']],
    ['a wrong key', {encryption: true, encryptionKey: 'abc'}, ['encryptionKey']],
    ['a good key', {encryption: true, encryptionKey: `${'A'.repeat(43)}=`}, []],
    ['a wrong label', {labels: [{key: '-', value: ''}]}, ['labels']],
    ['a wrong annotation', {annotations: [{key: 'a', value: '{}'}]}, ['annotations']],
  ])('finds problems with %s', (_, change, fields) => expect(Object.keys(errorsOf(change))).toEqual(fields));

  it('depends on what exists and is allowed', () => {
    expect(errorsOf({encryption: true})).toEqual({encryptionKey: 'Required'});
    expect(errorsOf({encryption: true}, {hasEncryptionKey: true})).toEqual({});
    expect(errorsOf({name: 'abc'}, {minNameLength: 3})).toEqual({});
    expect(errorsOf({labels: [{key: 'x', value: ''}]}, {restrictedLabels: ['x']})).toHaveProperty('labels');
  });
});

it('selects a proxy mode that works', () => {
  const cilium = {cni: 'cilium', konnectivity: true, version: '1.33.4'} as const;
  expect(nextProxyMode({...cilium, proxyMode: 'ipvs'}, true)).toBe('ebpf');
  expect(nextProxyMode({...cilium, proxyMode: 'iptables'}, false)).toBe('iptables');
  expect(nextProxyMode({...cilium, konnectivity: false, proxyMode: 'ebpf'}, true)).toBe('iptables');
  const canal = {...cilium, cni: 'canal'} as const;
  expect(nextProxyMode({...canal, proxyMode: 'ebpf'}, true)).toBe('ipvs');
  expect(nextProxyMode({...canal, version: '1.35.1', proxyMode: 'ipvs'}, false)).toBe('nftables');
  expect(nextProxyMode({...canal, version: '1.35.1', proxyMode: 'ipvs'}, true)).toBe('ipvs');
});

it('offers versions of Canal that support dual stack', () => {
  const versions = ['v3.27', 'v3.8', 'v3.22'];
  expect(cniVersions(versions, {cni: 'canal', ipFamily: 'IPv4'})).toEqual(['v3.8', 'v3.22', 'v3.27']);
  expect(cniVersions(versions, {cni: 'canal', ipFamily: DUAL_STACK})).toEqual(['v3.22', 'v3.27']);
});

describe('the rules of the administrators', () => {
  const settings = {
    enableDashboard: false,
    opaOptions: {enabled: true, enforced: true},
    mlaOptions: {loggingEnabled: true},
    staticLabels: [
      {key: 'team', values: ['a', 'b'], default: true},
      {key: 'cost', values: ['1'], protected: true},
      {key: 'other', values: ['1']},
    ],
  } as GlobalSettings;
  const datacenter = {
    metadata: {name: 'fra'},
    spec: {
      seed: 's',
      enforceAuditLogging: true,
      enforcePodSecurityPolicy: true,
      disableCsiDriver: true,
      kubelb: {enforced: true, enableGatewayAPI: true},
    },
  } as Datacenter;
  const rules = toRules({
    datacenter,
    settings,
    eventRateLimit: {enabled: true, enforced: false, defaults: {server: NEW_LIMIT}},
    isEnterprise: true,
    sshKeys: true,
  });

  it('decide about a new cluster', () => {
    expect(applyRules({}, rules)).toMatchObject({
      labels: [
        {key: 'cost', value: '1'},
        {key: 'team', value: 'a'},
      ],
      admissionPlugins: ['PodSecurityPolicy', 'EventRateLimit'],
      eventRateLimits: {server: NEW_LIMIT},
      auditLogging: true,
      disableCsi: true,
      kubelb: true,
      kubelbClass: false,
      kubelbGatewayApi: true,
      dashboard: false,
      opa: true,
      logging: true,
      monitoring: false,
    });
  });

  it('leave a template as it is, except for the ones of the datacenter', () => {
    const template = {labels: {a: 'b'}, spec: {opaIntegration: {enabled: false}}};
    expect(applyRules(template, templateRules(rules))).toMatchObject({
      labels: [{key: 'a', value: 'b'}],
      admissionPlugins: ['PodSecurityPolicy'],
      auditLogging: true,
      opa: false,
      logging: false,
    });
  });

  it('offer KubeLB only where it is available', () => {
    const available = (kubelb?: object, enableForAllDatacenters = false, isEnterprise = true): boolean =>
      toRules({datacenter: {spec: {kubelb}}, seed: {kubelb: {enableForAllDatacenters}}, isEnterprise, sshKeys: true})
        .kubelb.available;
    expect(available()).toBe(false);
    expect(available({enabled: true})).toBe(true);
    expect(available(undefined, true)).toBe(true);
    expect(available({enabled: false}, true)).toBe(false);
    expect(available({enforced: true}, false, false)).toBe(false);
  });
});
