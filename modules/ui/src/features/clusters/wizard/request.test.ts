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
import type {CreateClusterSpec} from '@/api/generated';
import {PROVIDER_KEYS, type Provider} from '@/lib/clusters';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {nodeDefaults} from '../nodes/model';
import {PROVIDER_FORMS} from '../providers';
import {applyRules, toRules} from '../spec/rules';
import {DUAL_STACK, toValues} from '../spec/values';
import {
  hasCredentials,
  templateCluster,
  toCreateCluster,
  withoutCredentials,
  wizardResolver,
  type WizardValues,
} from './request';
import {defaultCluster} from './test-defaults';

const MODES: RecordingMode[] = ['min', 'full', 'preset'];
const CASES = PROVIDER_KEYS.flatMap(provider => MODES.map(mode => [provider, mode] as const)).filter(
  ([provider, mode]) =>
    import.meta.glob('../../../test/recordings/*.json')[`../../../test/recordings/${provider}-${mode}.json`],
);

interface Csi {
  username?: string;
  password?: string;
  endpoint?: string;
  port?: number;
  storageContainer?: string;
  fstype?: string;
  storageProfile?: string;
  filesystem?: string;
}

/** What was entered in the step "Settings". Most fields have the name that they have in the request. */
function cloudValues(provider: Provider, body: CreateClusterSpec): object {
  const {defaults} = PROVIDER_FORMS[provider]!.cluster;
  const spec = body.cluster!.spec!.cloud![provider as 'nutanix'] as Record<string, unknown>;
  const known = Object.fromEntries(Object.entries(spec).filter(([key, value]) => key in defaults && value !== null));
  const csi = (spec.csi ?? {}) as Csi;
  const {kubeconfig} = (spec.tinkerbell ?? {}) as {kubeconfig?: string};
  const special: Partial<Record<Provider, object>> = {
    baremetal: {kubeconfig},
    nutanix: {
      csiUsername: csi.username ?? '',
      csiPassword: csi.password ?? '',
      csiEndpoint: csi.endpoint ?? '',
      csiPort: csi.port ?? null,
      storageContainer: csi.storageContainer ?? '',
      fstype: csi.fstype ?? '',
    },
    vmwareclouddirector: {storageProfile: csi.storageProfile, filesystem: csi.filesystem},
  };
  return {...defaults, ...known, ...special[provider]};
}

function valuesOf(provider: Provider, body?: CreateClusterSpec): WizardValues {
  const base = defaultCluster(provider);
  return {
    provider,
    datacenter: `dc-${provider}`,
    base,
    cluster: {...toValues(base, provider), name: 'km-wizard-cluster-name-input-x'},
    sshKeys: [],
    preset: body?.cluster?.credential ?? '',
    cloud: body ? cloudValues(provider, body) : PROVIDER_FORMS[provider]!.cluster.defaults,
    nodes: nodeDefaults({provider, settings: {}, deployment: body?.nodeDeployment}),
    applications: [],
  };
}

describe('the request for a new cluster', () => {
  it('knows all recordings', () => expect(CASES).toHaveLength(38));

  for (const [provider, mode] of CASES) {
    it(`${provider} (${mode}) is the same as in the classic UI`, () => {
      const {body} = recording(provider, mode);
      const values = valuesOf(provider, body);
      if (provider === 'edge') {
        // The classic UI replaces Cilium by Canal, but keeps the version of Cilium. Here the field selects one.
        expect(values.cluster).toMatchObject({cni: 'canal', cniVersion: ''});
        values.cluster.cniVersion = '1.17.7';
      }
      expect(withoutEmpty(toCreateCluster(values))).toEqual(withoutEmpty(body));
    });
  }

  it('has the ranges for node ports and the key for the encryption', () => {
    const values = valuesOf('gcp');
    values.cluster = {...values.cluster, nodePortRanges: ['10.0.0.0/8'], encryption: true, encryptionKey: 'key'};
    const {cluster, encryptionAtRest} = toCreateCluster(values);
    expect(cluster!.spec!.cloud!.gcp).toMatchObject({nodePortsAllowedIPRanges: {cidrBlocks: ['10.0.0.0/8']}});
    expect(encryptionAtRest).toEqual({key: 'key'});
    expect(cluster!.spec!.encryptionConfiguration).toEqual({enabled: true});
  });
});

describe('the validation', () => {
  const rules = toRules({isEnterprise: true, sshKeys: true});
  const errorsOf = async (values: WizardValues) => {
    const options = {fields: {}, shouldUseNativeValidation: false};
    return (await wizardResolver(values.provider, rules)(values, undefined, options)).errors;
  };

  it('needs credentials only without a preset', async () => {
    const values = valuesOf('hetzner');
    expect((await errorsOf(values)).cloud).toHaveProperty('token');
    expect((await errorsOf({...values, preset: 'team'})).cloud).toBeUndefined();
  });

  it('checks what a preset leaves open', async () => {
    const values = valuesOf('vmwareclouddirector');
    expect(Object.keys((await errorsOf({...values, preset: 'team'})).cloud ?? {})).toEqual(['storageProfile']);
  });

  it.each(['', 'team'])('needs networks on GCP for dual stack, with the preset "%s"', async preset => {
    const values = {...valuesOf('gcp'), preset};
    values.cloud = {serviceAccount: 'eyJwcm9qZWN0X2lkIjoieCJ9', network: '', subnetwork: ''};
    expect((await errorsOf(values)).cloud).toBeUndefined();
    values.cluster = {...values.cluster, ipFamily: DUAL_STACK};
    expect((await errorsOf(values)).cloud).toMatchObject({
      network: {message: 'Required'},
      subnetwork: {message: 'Required'},
    });
    values.cloud = {...values.cloud, network: 'a', subnetwork: 'b'};
    expect((await errorsOf(values)).cloud).toBeUndefined();
  });
});

it('knows which settings of a provider exclude a preset', () => {
  const {defaults} = PROVIDER_FORMS.openstack!.cluster;
  const beside = {...defaults, floatingIPRequired: true, loadBalancerClasses: [{name: 'a', config: {}}]};
  expect(hasCredentials('openstack', beside)).toBe(false);
  expect(hasCredentials('openstack', {...beside, username: 'jane'})).toBe(true);
  expect(withoutCredentials('openstack', {...beside, username: 'jane'})).toEqual(beside);
  expect(hasCredentials('kubevirt', {kubeconfig: '', vpcName: 'a'})).toBe(false);
  expect(hasCredentials('vmwareclouddirector', PROVIDER_FORMS.vmwareclouddirector!.cluster.defaults)).toBe(false);
});

it('takes the cluster of a template without what belongs to the template itself', () => {
  const annotations = {
    team: 'a',
    presetName: 'p',
    user: 'jane@example.com',
    'kubermatic.io/initial-machinedeployment-request': '{}',
    'kubermatic.io/initial-application-installations-request': '[]',
    'kubermatic.io/initial-cni-values-request': '{"debug":true}',
  };
  const base = templateCluster({name: 'web', cluster: {annotations, spec: {opaIntegration: {enabled: true}}}}, 'happy');
  expect(base).toMatchObject({name: 'happy-web', annotations: {team: 'a'}});
  expect(Object.keys(base.annotations!)).toEqual(['team', 'kubermatic.io/initial-cni-values-request']);
  const values = applyRules(base, toRules({isEnterprise: true, sshKeys: true}));
  expect(values).toMatchObject({opa: true, cniValues: 'debug: true\n', annotations: [{key: 'team', value: 'a'}]});
});
