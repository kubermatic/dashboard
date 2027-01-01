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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {choose, fill} from '@/test/forms';
import {describe, expect, it} from 'vitest';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty, type RecordingMode} from '@/test/recordings';
import {aws} from './aws';

const KEYS = {accessKeyID: 'accesskeyid-x', secretAccessKey: 'accesskeysecret-x'};
const NODE = {instanceType: 'production', subnetID: 'id1', availabilityZone: 'availability_zone-1'};
const DATACENTER = {aws: {region: 'eu-central-1'}};
const ANSWERS = {
  vpcs: [
    {vpcId: 'vpcId-2', name: 'a'},
    {vpcId: 'vpcId-1', name: 'b', isDefault: true, ipv6CidrBlockAssociationSet: [{}]},
  ],
  securitygroups: {ids: ['sg-12345678']},
  subnets: [
    {id: 'id2', name: 'a', availability_zone: 'availability_zone-2'},
    {id: 'id1', name: 'b', availability_zone: 'availability_zone-1', isDefaultSubnet: true},
  ],
  sizes: [
    {name: 'large', architecture: 'x64', vcpus: 8, memory: 32, price: 0.5},
    {name: 'production', architecture: 'x64', vcpus: 2, memory: 4, price: 0.05},
    {name: 'arm-large', architecture: 'arm64', vcpus: 8, memory: 32, price: 0.4},
    {name: 'arm-small', architecture: 'arm64', vcpus: 2, memory: 4, price: 0.04, gpus: 1},
  ],
};

describe('AWS', () => {
  it.each<[RecordingMode, object, object]>([
    ['min', {...KEYS, vpcID: 'vpcId-1'}, NODE],
    [
      'full',
      {
        ...KEYS,
        vpcID: 'vpcId-1',
        securityGroupID: 'sg-12345678',
        routeTableID: 'rtb-12345678',
        instanceProfileName: 'instanceprofilename-x',
        roleARN: 'rolearn-x',
      },
      {...NODE, ami: 'ami-id-x'},
    ],
    ['preset', {}, NODE],
  ])('sends the same request as the classic UI (%s)', (mode, cloudValues, nodeValues) => {
    const {cluster, nodeDeployment} = recording('aws', mode).body;
    const cloud = aws.cluster.toSpec({...aws.cluster.defaults, ...cloudValues}) as object;
    expect(withoutEmpty(cloud)).toEqual(withoutEmpty(cluster?.spec?.cloud?.aws));
    expect(withoutEmpty(aws.nodes!.toSpec({...aws.nodes!.defaults(), ...nodeValues}, cloud))).toEqual(
      withoutEmpty(nodeDeployment?.spec?.template.cloud.aws),
    );
  });

  it.each<[RecordingMode, object]>([
    ['min', {cloud: KEYS}],
    ['preset', {preset: 'my-preset'}],
  ])('loads the same options and selects the same values as the classic UI (%s)', async (mode, options) => {
    const {body, lookups} = recording('aws', mode);
    const form = renderProvider('aws', aws, {...options, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    expect(withoutEmpty(form.nodeSpec())).toEqual(withoutEmpty(body.nodeDeployment?.spec?.template.cloud.aws));
    await waitFor(() => expect(distinctLookups(form.lookups, 'aws')).toEqual(distinctLookups(lookups, 'aws')));
  });

  it('needs both values of an assumed role for a lookup', async () => {
    const user = userEvent.setup();
    const form = renderProvider('aws', aws, {cloud: KEYS, datacenter: DATACENTER, answers: ANSWERS});
    await form.ready();
    await user.click(screen.getByRole('checkbox', {name: 'Enable Assume Role'}));
    await fill(user, document.body, /AssumeRole ARN/, 'arn');
    form.lookups.length = 0;
    await fill(user, document.body, /AssumeRole External ID/, 'ext');
    await waitFor(() =>
      expect(form.lookups).toContainEqual([
        '/api/v2/projects/p1/providers/aws/dc-aws/vpcs',
        {
          accesskeyid: 'accesskeyid-x',
          secretaccesskey: 'accesskeysecret-x',
          assumerolearn: 'arn',
          assumeroleexternalid: 'ext',
        },
      ]),
    );
    expect(form.lookups.every(([, headers]) => headers.assumeroleexternalid === 'ext')).toBe(true);
    expect(form.cloudSpec()).toMatchObject({assumeRoleARN: 'arn', assumeRoleExternalID: 'ext'});
  });

  it('offers only what supports dual stack', async () => {
    const answers = {...ANSWERS, subnets: [...ANSWERS.subnets, {id: 'id3', ipv4cidr: '1', ipv6cidr: '2'}]};
    const form = renderProvider('aws', aws, {cloud: KEYS, dualStack: true, datacenter: DATACENTER, answers});
    await form.ready();
    expect(form.nodeSpec()).toMatchObject({subnetID: 'id3'});
  });

  it('changes existing machines', async () => {
    const user = userEvent.setup();
    const nodeSpec = {
      ...NODE,
      instanceType: 'large',
      diskSize: 30,
      volumeType: 'gp3',
      subnetID: 'id2',
      availabilityZone: 'availability_zone-2',
      ami: '',
      tags: {team: 'shop'},
      isSpotInstance: true,
      spotInstanceMaxPrice: '0.5',
      spotInstancePersistentRequest: true,
      assignPublicIP: true,
      ebsVolumeEncrypted: true,
    };
    const form = renderProvider('aws', aws, {clusterId: 'c1', nodeSpec, datacenter: DATACENTER, answers: ANSWERS});
    await waitFor(() => expect(form.quota()).toEqual({diskSizeGB: 30, awsSize: ANSWERS.sizes[0]}));
    expect(form.nodeSpec()).toEqual(nodeSpec);
    expect(form.lookups).toHaveLength(2);
    expect(form.lookups).toContainEqual(['/api/v2/projects/p1/clusters/c1/providers/aws/subnets', {}]);
    expect(form.lookups).toContainEqual(['/api/v2/projects/p1/clusters/c1/providers/aws/sizes', {}]);

    await user.click(screen.getByRole('radio', {name: 'arm64'}));
    expect(form.nodeSpec()).toMatchObject({instanceType: 'arm-small'});
    await choose(user, document.body, /Node Size/, /arm-large/);
    await choose(user, document.body, /Subnet ID/, 'b (id1)');
    await user.click(screen.getByRole('checkbox', {name: 'Spot Instance'}));
    expect(form.nodeSpec()).toMatchObject({
      instanceType: 'arm-large',
      subnetID: 'id1',
      availabilityZone: 'availability_zone-1',
      isSpotInstance: false,
      spotInstanceMaxPrice: '',
      spotInstancePersistentRequest: false,
    });
  });

  it('checks the values', () => {
    const errors = (part: 'cluster' | 'nodes', values: object) => {
      const defaults = part === 'cluster' ? {...KEYS, vpcID: 'vpc'} : NODE;
      const all = {...(part === 'cluster' ? aws.cluster.defaults : aws.nodes!.defaults()), ...defaults, ...values};
      return aws[part]!.schema.safeParse(all).error?.issues.map(({message}) => message);
    };
    expect(errors('cluster', {})).toBeUndefined();
    expect(errors('cluster', {securityGroupID: 'sg-1'})).toHaveLength(1);
    expect(errors('cluster', {routeTableID: 'rtb-123456789'})).toHaveLength(1);
    expect(errors('cluster', {useAssumeRole: true})).toEqual(['Required', 'Required']);
    expect(errors('nodes', {})).toBeUndefined();
    expect(errors('nodes', {diskSize: 9})).toEqual(['Minimum is 10.']);
    expect(errors('nodes', {isSpotInstance: true})).toEqual(['Required']);
    expect(errors('nodes', {isSpotInstance: true, spotInstanceMaxPrice: 0})).toEqual(['Minimum is 0.0001.']);
  });
});
