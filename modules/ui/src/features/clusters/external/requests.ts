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
  Body,
  ExternalClusterCloudSpec,
  ExternalClusterMachineDeployment,
  NodeDeploymentSpec,
} from '@/api/generated';
import {encodeBase64} from '@/lib/base64';
import {integer, required, resourceName} from '@/lib/validation';

/** Providers whose managed clusters KKP can import and create. */
export const CLOUDS = ['aks', 'eks', 'gke'] as const;
export type CloudName = (typeof CLOUDS)[number];

/** A name of a form field, and what its value has to match. */
export type Rules = Record<string, z.ZodType>;

/** A schema whose rules depend on the values. All fields are checked, so that all errors are visible at once. */
export const schemaOf = <T>(rules: (values: T) => Rules): z.ZodType<T, T> =>
  z.custom<T>().superRefine((values, context) => {
    for (const [name, rule] of Object.entries(rules(values))) {
      const path = name.split('.');
      const value = path.reduce<unknown>((parent, key) => (parent as Record<string, unknown>)?.[key], values);
      const message = rule.safeParse(value).error?.issues[0]?.message;
      if (message) {
        context.addIssue({code: 'custom', path, message});
      }
    }
  });

export interface Credentials {
  /** Name of a preset. Replaces the other values, except for the region. */
  preset: string;
  tenantID: string;
  subscriptionID: string;
  clientID: string;
  clientSecret: string;
  accessKeyID: string;
  secretAccessKey: string;
  region: string;
  useAssumeRole: boolean;
  assumeRoleARN: string;
  assumeRoleExternalID: string;
  serviceAccount: string;
}

export const NO_CREDENTIALS: Credentials = {
  preset: '',
  tenantID: '',
  subscriptionID: '',
  clientID: '',
  clientSecret: '',
  accessKeyID: '',
  secretAccessKey: '',
  region: '',
  useAssumeRole: false,
  assumeRoleARN: '',
  assumeRoleExternalID: '',
  serviceAccount: '',
};

const prefixed = (prefix: string, names: readonly string[]): Rules =>
  Object.fromEntries(names.map(name => [`${prefix}.${name}`, required]));

export function credentialRules(provider: CloudName, {preset, useAssumeRole}: Credentials): Rules {
  const region = provider === 'eks' ? ['region'] : [];
  const manual = {
    aks: ['tenantID', 'subscriptionID', 'clientID', 'clientSecret'],
    eks: ['accessKeyID', 'secretAccessKey', ...(useAssumeRole ? ['assumeRoleARN', 'assumeRoleExternalID'] : [])],
    gke: ['serviceAccount'],
  }[provider];
  return prefixed('credentials', [...(preset ? [] : manual), ...region]);
}

/** Encodes a text, unless the user did that already. The API needs the padding, and does not accept the variant for URLs. */
export function encoded(text: string): string {
  const data = text.replace(/\s/g, '');
  return data.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(data) ? data : encodeBase64(text);
}

/** The credentials as the API wants them, without the preset. */
function credentialSpec(provider: CloudName, credentials: Credentials): Record<string, string> {
  const {preset, region} = credentials;
  if (preset) {
    return provider === 'eks' ? {region} : {};
  }
  switch (provider) {
    case 'aks': {
      const {tenantID, subscriptionID, clientID, clientSecret} = credentials;
      return {tenantID, subscriptionID, clientID, clientSecret};
    }
    case 'eks': {
      const {accessKeyID, secretAccessKey, useAssumeRole, assumeRoleARN, assumeRoleExternalID} = credentials;
      return {accessKeyID, secretAccessKey, region, ...(useAssumeRole && {assumeRoleARN, assumeRoleExternalID})};
    }
    case 'gke':
      return {serviceAccount: encoded(credentials.serviceAccount.trim())};
  }
}

/** The headers that carry the credentials. */
export function credentialHeaders(provider: CloudName, credentials: Credentials): Record<string, string> {
  const spec = Object.entries(credentialSpec(provider, credentials))
    .filter(([, value]) => value)
    // The headers are named like the fields: "tenantID" is "TenantID".
    .map(([name, value]): [string, string] => [name[0]!.toUpperCase() + name.slice(1), value]);
  return {...(credentials.preset && {Credential: credentials.preset}), ...Object.fromEntries(spec)};
}

/** A cluster that exists at the provider. */
export interface ClusterChoice {
  name?: string;
  imported?: boolean;
  location?: string;
  resourceGroup?: string;
  region?: string;
  zone?: string;
}

export function importBody(provider: CloudName, credentials: Credentials, cluster: ClusterChoice): Body {
  const {name, location, resourceGroup, zone} = cluster;
  const place = {aks: {resourceGroup, location}, eks: {}, gke: {zone}}[provider];
  return {name, cloud: {[provider]: {name, ...credentialSpec(provider, credentials), ...place}}};
}

export interface Pool {
  name: string;
  vmSize: string;
  /** `System` or `User`. */
  mode: string;
  count: number | null;
  autoscaling: boolean;
  maxCount: number | null;
  minCount: number | null;
}

export interface ClusterValues {
  provider: CloudName | '';
  credentials: Credentials;
  name: string;
  aks: {version: string; location: string; resourceGroup: string; pool: Pool};
  eks: {version: string; roleArn: string; vpcId: string; subnetIds: string[]; securityGroupIds: string[]};
  gke: {
    zone: string;
    /** `Manual` for a fixed version, `Auto` for a release channel. */
    mode: string;
    releaseChannel: string;
    version: string;
    machineType: string;
    diskType: string;
    diskSizeGb: number | null;
    nodeCount: number | null;
  };
}

export const NEW_POOL: Pool = {
  name: '',
  vmSize: '',
  mode: 'System',
  count: 1,
  autoscaling: true,
  maxCount: 5,
  minCount: 1,
};

export const NEW_CLUSTER: ClusterValues = {
  provider: '',
  credentials: NO_CREDENTIALS,
  name: '',
  aks: {version: '', location: '', resourceGroup: '', pool: NEW_POOL},
  eks: {version: '', roleArn: '', vpcId: '', subnetIds: [], securityGroupIds: []},
  gke: {
    zone: '',
    mode: 'Manual',
    releaseChannel: 'Regular',
    version: '',
    machineType: '',
    diskType: '',
    diskSizeGb: 100,
    nodeCount: 1,
  },
};

export const MAX_NODES = 1000;
const nodeCount = integer(1, MAX_NODES);
export const oneOrMore = z.array(z.string()).min(1, 'Required');
export const gkeName = required.regex(
  /^[a-z]([-a-z0-9]{0,38}[a-z0-9])?$/,
  "Node pool names must start with a lowercase letter followed by up to 39 lowercase letters, numbers, or hyphens. They can't end with a hyphen.",
);
export const gkeDiskSize = integer(10, 65536);

export function scalingRules(
  prefix: string,
  {autoscaling, minCount, maxCount}: Pick<Pool, 'autoscaling' | 'minCount' | 'maxCount'>,
): Rules {
  return autoscaling
    ? {
        [`${prefix}maxCount`]: integer(minCount ?? 1, MAX_NODES),
        [`${prefix}minCount`]: nodeCount,
        [`${prefix}count`]: integer(minCount ?? 1, maxCount ?? MAX_NODES),
      }
    : {[`${prefix}count`]: nodeCount};
}

export const poolRules = (prefix: string, pool: Pool): Rules => ({
  [`${prefix}name`]: required.regex(
    /^[a-z0-9]{0,12}$/,
    'Node pool Name must contain only lowercase letters and numbers, must be 12 or fewer characters.',
  ),
  [`${prefix}vmSize`]: required,
  ...scalingRules(prefix, pool),
});

export function detailRules(provider: CloudName, values: ClusterValues): Rules {
  switch (provider) {
    case 'aks':
      return {
        name: resourceName('Name'),
        ...prefixed('aks', ['version', 'location', 'resourceGroup']),
        ...poolRules('aks.pool.', values.aks.pool),
      };
    case 'eks':
      return {
        name: resourceName('Name'),
        ...prefixed('eks', ['version', 'roleArn', 'vpcId']),
        'eks.subnetIds': oneOrMore,
        'eks.securityGroupIds': oneOrMore,
      };
    case 'gke':
      return {
        name: gkeName,
        ...prefixed('gke', ['zone', 'version']),
        'gke.diskSizeGb': gkeDiskSize,
        'gke.nodeCount': nodeCount,
      };
  }
}

/** AKS and EKS choose the patch version themselves when it is zero or missing: "1.32.0" is "1.32". */
export function shortVersion(version: string): string {
  const [major, minor, patch] = version.split('.');
  return minor && !(Number(patch) > 0) ? `${major}.${minor}` : version;
}

export const poolSettings = ({mode, vmSize, count, autoscaling, maxCount, minCount}: Pool) => ({
  mode,
  vmSize,
  count: count!,
  enableAutoScaling: autoscaling,
  ...(autoscaling && {scalingConfig: {maxCount: maxCount!, minCount: minCount!}}),
});

export function clusterBody(provider: CloudName, values: ClusterValues): Body {
  const {name, credentials} = values;
  const cloud = (place: object): ExternalClusterCloudSpec => ({
    [provider]: {name, ...credentialSpec(provider, credentials), ...place},
  });
  switch (provider) {
    case 'aks': {
      const {location, resourceGroup, pool} = values.aks;
      const version = shortVersion(values.aks.version);
      const machineDeploymentSpec = {name: pool.name, basicSettings: poolSettings(pool)};
      return {
        name,
        cloud: cloud({resourceGroup, location}),
        spec: {aksclusterSpec: {kubernetesVersion: version, machineDeploymentSpec}, version},
      };
    }
    case 'eks': {
      const {roleArn, vpcId, subnetIds, securityGroupIds} = values.eks;
      const version = shortVersion(values.eks.version);
      const vpcConfigRequest = {vpcId, subnetIds, securityGroupIds};
      return {name, cloud: cloud({}), spec: {eksclusterSpec: {roleArn, version, vpcConfigRequest}, version}};
    }
    case 'gke': {
      const {zone, mode, releaseChannel, version, machineType, diskType, diskSizeGb, nodeCount} = values.gke;
      // The generated type does not know the name of the node pool.
      const nodeConfig = {name: DEFAULT_POOL, diskSizeGb: diskSizeGb!, diskType, machineType};
      return {
        name,
        cloud: cloud({zone}),
        spec: {
          gkeclusterSpec: {
            initialClusterVersion: version,
            initialNodeCount: nodeCount!,
            nodeConfig,
            ...(mode === 'Auto' && {releaseChannel: releaseChannel.toUpperCase()}),
          },
        },
      };
    }
  }
}

/** GKE gives the first node pool this name. */
export const DEFAULT_POOL = 'default-pool';

export interface AksPoolValues extends Pool {
  version: string;
}

export const aksPoolBody = (values: AksPoolValues): ExternalClusterMachineDeployment => ({
  name: values.name,
  cloud: {aks: {basicSettings: {...poolSettings(values), orchestratorVersion: values.version}}},
});

export interface EksPoolValues {
  name: string;
  nodeRole: string;
  architecture: string;
  instanceTypes: string[];
  diskSize: number | null;
  subnets: string[];
  desiredSize: number | null;
  maxSize: number | null;
  minSize: number | null;
}

export const eksPoolBody = (values: EksPoolValues): ExternalClusterMachineDeployment => {
  const {name, desiredSize, maxSize, minSize, diskSize, ...rest} = values;
  const scalingConfig = {desiredSize: desiredSize!, maxSize: maxSize!, minSize: minSize!};
  return {name, cloud: {eks: {...rest, diskSize: diskSize!, scalingConfig}}};
};

export interface GkePoolValues {
  name: string;
  machineType: string;
  diskType: string;
  diskSizeGb: number | null;
  count: number | null;
  autoscaling: boolean;
  maxCount: number | null;
  minCount: number | null;
}

export const gkePoolBody = (values: GkePoolValues, version: string): ExternalClusterMachineDeployment => ({
  name: values.name,
  cloud: {
    gke: {
      config: {machineType: values.machineType, diskType: values.diskType, diskSizeGb: values.diskSizeGb!},
      ...(values.autoscaling && {
        autoscaling: {enabled: true, maxNodeCount: values.maxCount!, minNodeCount: values.minCount!},
      }),
    },
  },
  // The API fills in the rest of the template.
  spec: {replicas: values.count!, template: {versions: {kubelet: version}}} as NodeDeploymentSpec,
});

/** The version without what the provider adds to it: "v1.32.4-eks-1234" and "1.32.4-gke.12" are "1.32.4". */
export const plainVersion = (version = ''): string => version.replace(/^v/, '').split('-')[0]!;
