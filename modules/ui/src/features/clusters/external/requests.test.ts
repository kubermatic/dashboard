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
import {withoutEmpty} from '@/test/recordings';
import {
  aksPoolBody,
  clusterBody,
  credentialHeaders,
  eksPoolBody,
  gkePoolBody,
  importBody,
  NEW_CLUSTER,
  NEW_POOL,
  NO_CREDENTIALS,
  plainVersion,
  schemaOf,
  credentialRules,
  detailRules,
  shortVersion,
  type CloudName,
  type ClusterValues,
  type Credentials,
} from './requests';

interface Recording {
  lookups: [url: string, headers: Record<string, string>][];
  requests: {headers: Record<string, string>; body: object}[];
}

/** What the classic UI sent to the API for a new cluster. */
const RECORDINGS = import.meta.glob<Recording>('../../../test/recordings/external-*.json', {
  eager: true,
  import: 'default',
});
const recording = (provider: string, mode: string): Recording =>
  RECORDINGS[`../../../test/recordings/external-${provider}-${mode}.json`]!;

const lowerCase = (headers: object): object =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

const MANUAL: Record<CloudName, Partial<Credentials>> = {
  aks: {tenantID: 'tenant-x', subscriptionID: 'subscription-x', clientID: 'client-x', clientSecret: 'secret-x'},
  eks: {accessKeyID: 'key-x', secretAccessKey: 'secret-x', region: 'eu-central-1'},
  gke: {serviceAccount: '{"project_id":"x"}'},
};

const DETAILS: Record<CloudName, Partial<ClusterValues>> = {
  aks: {
    aks: {
      version: '1.32.0',
      location: 'eastus',
      resourceGroup: 'group-1',
      pool: {...NEW_POOL, name: 'pool1', vmSize: 'Standard_DS2_v2'},
    },
  },
  eks: {
    eks: {
      version: '1.32.0',
      roleArn: 'arn:aws:iam::1:role/eks-role',
      vpcId: 'vpc-1',
      subnetIds: ['subnet-1', 'subnet-2'],
      securityGroupIds: ['sg-1'],
    },
  },
  gke: {
    gke: {
      ...NEW_CLUSTER.gke,
      zone: 'us-central1-c',
      version: '1.33.4',
      machineType: 'e2-medium',
      diskType: 'pd-standard',
    },
  },
};

const valuesFor = (provider: CloudName, mode: string): ClusterValues => ({
  ...NEW_CLUSTER,
  provider,
  name: 'my-cluster',
  credentials: {
    ...NO_CREDENTIALS,
    ...(mode === 'preset' ? {preset: 'my-preset', region: provider === 'eks' ? 'eu-central-1' : ''} : MANUAL[provider]),
  },
  ...DETAILS[provider],
});

describe.each(['aks', 'eks', 'gke'] as const)('requests of the classic UI for %s', provider => {
  it.each(['manual', 'preset'])('are the same (%s)', mode => {
    const values = valuesFor(provider, mode);
    const {requests} = recording(provider, mode);
    expect(withoutEmpty(clusterBody(provider, values))).toEqual(withoutEmpty(requests[0]!.body));
    expect(lowerCase(credentialHeaders(provider, values.credentials))).toEqual(requests[0]!.headers);
  });

  it('accept complete values and name what is missing', () => {
    const rules = (values: ClusterValues) => ({
      ...credentialRules(provider, values.credentials),
      ...detailRules(provider, values),
    });
    const schema = schemaOf(rules);
    expect(schema.safeParse(valuesFor(provider, 'manual')).success).toBe(true);
    const missing = schema.safeParse({...NEW_CLUSTER, provider}).error!.issues.map(({path}) => path.join('.'));
    expect(missing).toEqual(expect.arrayContaining(['name', `${provider}.version`]));
  });
});

it('sends the role to assume only when it is enabled', () => {
  const credentials = {...NO_CREDENTIALS, ...MANUAL.eks, assumeRoleARN: 'arn', assumeRoleExternalID: 'id'};
  expect(credentialHeaders('eks', credentials)).not.toHaveProperty('AssumeRoleARN');
  expect(credentialHeaders('eks', {...credentials, useAssumeRole: true})).toMatchObject({
    AssumeRoleARN: 'arn',
    AssumeRoleExternalID: 'id',
  });
});

it('sends the channel instead of a fixed version', () => {
  const values = valuesFor('gke', 'preset');
  const body = clusterBody('gke', {...values, gke: {...values.gke, mode: 'Auto', releaseChannel: 'Rapid'}});
  expect(body.spec?.gkeclusterSpec?.releaseChannel).toBe('RAPID');
});

it('imports what exists at the provider', () => {
  const credentials = {...NO_CREDENTIALS, preset: 'my-preset'};
  expect(importBody('aks', credentials, {name: 'a', resourceGroup: 'g', location: 'eastus'})).toEqual({
    name: 'a',
    cloud: {aks: {name: 'a', resourceGroup: 'g', location: 'eastus'}},
  });
  expect(importBody('eks', {...credentials, region: 'r'}, {name: 'a', region: 'r'})).toEqual({
    name: 'a',
    cloud: {eks: {name: 'a', region: 'r'}},
  });
  expect(importBody('gke', credentials, {name: 'a', zone: 'z'})).toEqual({
    name: 'a',
    cloud: {gke: {name: 'a', zone: 'z'}},
  });
});

it('checks the number of nodes against the limits of the autoscaler', () => {
  const values = valuesFor('aks', 'preset');
  const errors = (pool: object) =>
    schemaOf<ClusterValues>(all => detailRules('aks', all))
      .safeParse({...values, aks: {...values.aks, pool: {...values.aks.pool, ...pool}}})
      .error?.issues.map(({path}) => path.at(-1));
  expect(errors({count: 6})).toEqual(['count']);
  expect(errors({count: 6, autoscaling: false})).toBeUndefined();
  expect(errors({name: 'Pool'})).toEqual(['name']);
});

it('creates node pools', () => {
  const pool = {name: 'pool1', vmSize: 'Standard_DS2_v2', mode: 'User', count: 2, maxCount: 5, minCount: 1};
  expect(aksPoolBody({...pool, version: '1.32.4', autoscaling: false})).toEqual({
    name: 'pool1',
    cloud: {
      aks: {
        basicSettings: {
          mode: 'User',
          vmSize: 'Standard_DS2_v2',
          count: 2,
          enableAutoScaling: false,
          orchestratorVersion: '1.32.4',
        },
      },
    },
  });
  expect(
    eksPoolBody({
      name: 'pool1',
      nodeRole: 'arn:role',
      architecture: 'x86_64',
      instanceTypes: ['t3.medium'],
      diskSize: 20,
      subnets: ['subnet-1'],
      desiredSize: 1,
      maxSize: 2,
      minSize: 1,
    }),
  ).toEqual({
    name: 'pool1',
    cloud: {
      eks: {
        nodeRole: 'arn:role',
        architecture: 'x86_64',
        instanceTypes: ['t3.medium'],
        diskSize: 20,
        subnets: ['subnet-1'],
        scalingConfig: {desiredSize: 1, maxSize: 2, minSize: 1},
      },
    },
  });
  const gke = {name: 'pool1', machineType: 'm', diskType: 'd', diskSizeGb: 100, count: 1, maxCount: 5, minCount: 1};
  expect(gkePoolBody({...gke, autoscaling: true}, '1.32.4')).toEqual({
    name: 'pool1',
    cloud: {
      gke: {
        config: {machineType: 'm', diskType: 'd', diskSizeGb: 100},
        autoscaling: {enabled: true, maxNodeCount: 5, minNodeCount: 1},
      },
    },
    spec: {replicas: 1, template: {versions: {kubelet: '1.32.4'}}},
  });
});

it('shortens versions', () => {
  expect(['1.32.0', '1.32', '1.33.4'].map(shortVersion)).toEqual(['1.32', '1.32', '1.33.4']);
  expect(['v1.32.4-eks-1', '1.32.4-gke.12', 'v1.32.4', undefined].map(plainVersion)).toEqual([
    '1.32.4',
    '1.32.4',
    '1.32.4',
    '',
  ]);
});
