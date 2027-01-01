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
import type {Datacenter, GlobalSettings, NodeDeployment, Project} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {applyMergePatch} from '@/lib/merge-patch';
import {withoutEmpty} from '@/test/recordings';
import {
  availableSystems,
  defaultProfile,
  nodeDefaults,
  nodesSchema,
  profilesFor,
  replacesMachines,
  toDeploymentPatch,
  toNodeDeployment,
  type NodesValues,
} from './model';
import recorded from './recorded.json';
import {deploymentOf, SETTINGS} from './test-deployment';

const defaults = (provider: Provider, deployment?: NodeDeployment, more = {}): NodesValues =>
  nodeDefaults({provider, settings: SETTINGS, deployment, ...more});

const HETZNER = {type: 'cx32', network: 'net-1'};
const AWS = {
  instanceType: 't3.large',
  diskSize: 30,
  volumeType: 'gp3',
  ami: 'ami-1',
  tags: {team: 'shop'},
  subnetID: 'id1',
  availabilityZone: 'availability_zone-1',
  assignPublicIP: true,
  isSpotInstance: false,
  spotInstancePersistentRequest: false,
  ebsVolumeEncrypted: true,
};

describe('requests for machine deployments', () => {
  it('creates the same as the classic UI', () => {
    const hetzner = {...defaults('hetzner'), kubelet: '1.33.4', osp: 'osp-ubuntu', cloud: {type: 'cx22'}};
    expect(withoutEmpty(toNodeDeployment(hetzner, 'hetzner', {network: 'net-1'}))).toEqual(
      withoutEmpty(recorded.hetznerAdd),
    );

    const initial = defaults('aws');
    const aws: NodesValues = {
      ...initial,
      name: 'pool-2',
      kubelet: '1.33.4',
      replicas: 4,
      osp: 'osp-ubuntu',
      labels: [{key: 'tier', value: 'db'}],
      annotations: [{key: 'note', value: 'a'}],
      deploymentAnnotations: [{key: 'owner', value: 'kim'}],
      taints: [{key: 'k', value: 'v', effect: 'NoSchedule'}],
      cloud: {
        ...initial.cloud,
        instanceType: 'production',
        subnetID: 'id1',
        availabilityZone: 'availability_zone-1',
        assignPublicIP: false,
      },
    };
    expect(withoutEmpty(toNodeDeployment(aws, 'aws', {}))).toEqual(withoutEmpty(recorded.awsAdd));
  });

  it('changes the number of machines', () => {
    const deployment = deploymentOf('hetzner', HETZNER);
    const values = defaults('hetzner', deployment);
    const [old, next] = [values, {...values, replicas: 5}].map(v => toNodeDeployment(v, 'hetzner', {network: 'net-1'}));
    const result = applyMergePatch(deployment, toDeploymentPatch(next!, old!));
    const classic = applyMergePatch(deployment, recorded.hetznerEdit);
    expect(replacesMachines(next!, old!)).toBe(false);
    // The classic UI resets the size when its dialog opens.
    expect(classic).toHaveProperty('spec.template.cloud.hetzner.type', 'cx22');
    expect(withoutEmpty(applyMergePatch(result, {spec: {template: {cloud: {hetzner: {type: 'cx22'}}}}}))).toEqual(
      withoutEmpty(classic),
    );
  });

  it('removes what the user has removed', () => {
    const deployment = deploymentOf('aws', AWS);
    const values = defaults('aws', deployment);
    const changed: NodesValues = {
      ...values,
      replicas: 5,
      os: 'flatcar',
      osp: 'osp-flatcar',
      disableAutoUpdate: false,
      labels: [
        {key: 'tier', value: 'web'},
        {key: 'new', value: 'n'},
      ],
      annotations: [{key: 'note', value: 'a'}],
      taints: [],
      cloud: {...values.cloud, instanceType: 'production'},
    };
    const [old, next] = [values, changed].map(v => toNodeDeployment(v, 'aws', {}));
    const patch = toDeploymentPatch(next!, old!);
    expect(withoutEmpty(applyMergePatch(deployment, patch))).toEqual(
      withoutEmpty(applyMergePatch(deployment, recorded.awsEdit)),
    );
    expect(replacesMachines(next!, old!)).toBe(true);
  });

  /** The patch for the provider after a change in its fields. */
  function cloudPatch(provider: Provider, stored: object, change: object): unknown {
    const values = defaults(provider, deploymentOf(provider, stored));
    const [old, next] = [values, {...values, cloud: {...values.cloud, ...change}}].map(v =>
      toNodeDeployment(v, provider, {}),
    );
    const patch = toDeploymentPatch(next!, old!) as NodeDeployment;
    return patch.spec?.template.cloud[provider as 'aws'];
  }

  it('sends only what has changed at the provider', () => {
    // No form knows the role.
    const aws = {...AWS, assumeRoleARN: 'arn:role'};
    expect(cloudPatch('aws', aws, {})).toBeUndefined();
    expect(cloudPatch('aws', aws, {tags: []})).toEqual({tags: {team: null}});

    const kubevirt = {
      instancetype: {name: 'standard-2', kind: 'VirtualMachineInstancetype'},
      preference: {name: 'linux', kind: 'VirtualMachinePreference'},
      primaryDiskOSImage: 'img',
      primaryDiskStorageClassName: 'fast',
      primaryDiskSize: '25G',
    };
    expect(cloudPatch('kubevirt', kubevirt, {})).toBeUndefined();
    const custom = {mode: 'custom', cpus: 4, memory: 8000, memoryUnit: 'M'};
    expect(cloudPatch('kubevirt', kubevirt, custom)).toEqual({
      cpus: '4',
      memory: '8000M',
      instancetype: null,
      preference: null,
    });

    const openstack = {flavor: 'm1', image: 'img', diskSize: 40};
    expect(cloudPatch('openstack', openstack, {})).toBeUndefined();
    expect(cloudPatch('openstack', openstack, {useCustomDisk: false})).toEqual({diskSize: null});
  });

  it('sends the operating system as a whole', () => {
    const deployment = deploymentOf('aws', AWS);
    deployment.spec!.template.operatingSystem = {
      rhel: {rhelSubscriptionManagerUser: 'kim', rhelSubscriptionManagerPassword: 'old'},
    };
    const values = defaults('aws', deployment);
    const [old, next] = [values, {...values, rhel: {...values.rhel, password: 'new'}}].map(v =>
      toNodeDeployment(v, 'aws', {}),
    );
    expect(toDeploymentPatch(next!, old!).spec?.template?.operatingSystem).toMatchObject({
      rhel: {rhelSubscriptionManagerUser: 'kim', rhelSubscriptionManagerPassword: 'new'},
    });
    expect(toDeploymentPatch(old!, old!)).toEqual({});
  });

  it('removes the limits of the autoscaler', () => {
    const values = defaults('hetzner', deploymentOf('hetzner', HETZNER));
    const [old, next] = [values, {...values, minReplicas: null, maxReplicas: null}].map(v =>
      toNodeDeployment(v, 'hetzner', {}),
    );
    expect(toDeploymentPatch(next!, old!).spec).toMatchObject({minReplicas: null, maxReplicas: null});
  });
});

describe('defaults', () => {
  it('follows the settings of the administrator for updates', () => {
    const deployment = deploymentOf('hetzner', HETZNER);
    const options = (autoUpdatesEnabled: boolean, autoUpdatesEnforced: boolean): {settings: GlobalSettings} => ({
      settings: {...SETTINGS, machineDeploymentOptions: {autoUpdatesEnabled, autoUpdatesEnforced}},
    });
    expect(defaults('hetzner', undefined, options(true, false)).upgradeOnBoot).toBe(true);
    expect(defaults('hetzner', undefined, options(false, false)).disableAutoUpdate).toBe(true);
    deployment.spec!.template.operatingSystem = {ubuntu: {distUpgradeOnBoot: false}};
    expect(defaults('hetzner', deployment, options(true, false)).upgradeOnBoot).toBe(false);
    expect(defaults('hetzner', deployment, options(true, true)).upgradeOnBoot).toBe(true);
  });

  it('selects an operating system that is allowed', () => {
    const project: Project = {spec: {allowedOperatingSystems: {rockylinux: true}}};
    expect(availableSystems('aws')).toEqual(['ubuntu', 'flatcar', 'amzn2', 'rhel', 'rockylinux']);
    expect(availableSystems('hetzner', {allowedOperatingSystems: {ubuntu: true}})).toEqual(['ubuntu']);
    expect(defaults('hetzner', undefined, {project}).os).toBe('rockylinux');
    expect(defaults('anexia').os).toBe('flatcar');
    // Existing machines keep theirs.
    expect(defaults('hetzner', deploymentOf('hetzner', HETZNER), {project}).os).toBe('ubuntu');
  });

  it('selects a profile', () => {
    const profile = (name: string, provider: string, osVersion?: string): object => ({
      name,
      operatingSystem: 'ubuntu',
      osVersion,
      supportedCloudProviders: [provider],
    });
    const profiles = [profile('osp-ubuntu', 'gce'), profile('own', 'gce', '22.04'), profile('other', 'aws')];
    expect(profilesFor(profiles, 'gcp', 'ubuntu')).toEqual(['osp-ubuntu', 'own']);
    expect(profilesFor(profiles, 'gcp', 'ubuntu', '24.04')).toEqual(['osp-ubuntu']);
    const datacenter = {spec: {operatingSystemProfiles: {ubuntu: 'own'}}} as unknown as Datacenter;
    expect(defaultProfile(['osp-ubuntu', 'own'], 'ubuntu')).toBe('osp-ubuntu');
    expect(defaultProfile(['osp-ubuntu', 'own'], 'ubuntu', datacenter)).toBe('own');
    expect(defaultProfile(['osp-ubuntu'], 'ubuntu', datacenter)).toBe('');
  });
});

describe('validation', () => {
  const problems = (change: Partial<NodesValues>): string[] => {
    const values = {...defaults('hetzner'), cloud: {type: 'cx22'}, ...change};
    return (
      nodesSchema('hetzner')
        .safeParse(values)
        .error?.issues.map(({path}) => path.join('.')) ?? []
    );
  };

  it('accepts the defaults', () => expect(problems({})).toEqual([]));

  it.each<[Partial<NodesValues>, string[]]>([
    [{os: ''}, ['os']],
    [{name: 'Not valid'}, ['name']],
    [{replicas: null}, ['replicas']],
    [{replicas: 1001}, ['replicas']],
    [{replicas: 6, minReplicas: 1, maxReplicas: 5}, ['replicas']],
    [{minReplicas: 1}, ['maxReplicas']],
    [
      {network: {cidr: '10.0.0.1', gateway: 'x', dnsServers: ['x']}},
      ['network.cidr', 'network.gateway', 'network.dnsServers'],
    ],
    [{annotations: [{key: 'kubermatic.io/hidden', value: 'x'}]}, ['annotations.0.key']],
    [{annotations: [{key: 'a', value: '[x]'}]}, ['annotations.0.value']],
    [{taints: [{key: '', value: '', effect: 'NoExecute'}]}, ['taints.0.key']],
  ])('refuses %j', (change, expected) => expect(problems(change)).toEqual(expected));
});
