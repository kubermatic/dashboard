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

import type {Option} from '@/components/form-fields';
import {encodeBase64, isBase64} from '@/lib/base64';

export type FieldValue = string | string[] | number | null | undefined;
export type FieldValues = Record<string, FieldValue>;

export interface PresetField {
  /** The name in the API. */
  name: string;
  label: string;
  kind?: 'text' | 'file' | 'tags' | 'port' | 'select';
  required?: boolean;
  /** Hides what the user types. */
  secret?: boolean;
  /** Exactly one of the two fields must have a value. */
  alternative?: string;
  /** Is left out of the request when it is empty. */
  optional?: boolean;
  /** The API expects base64. */
  base64?: boolean;
  options?: Option[];
  id?: string;
  description?: string;
  placeholder?: string;
}

export interface Credentials {
  value: string;
  label: string;
  fields: PresetField[];
}

export interface PresetProvider {
  fields: PresetField[];
  /** Kinds of credentials to choose from. Their fields come first. */
  credentials?: Credentials[];
  /** The API expects the values inside of this key. */
  wrapper?: string;
}

const optional = (name: string, label: string, rest: Partial<PresetField> = {}): PresetField => ({
  name,
  label,
  ...rest,
});
const needed = (name: string, label: string, rest: Partial<PresetField> = {}): PresetField => ({
  name,
  label,
  required: true,
  ...rest,
});
const secret = (name: string, label: string, rest: Partial<PresetField> = {}): PresetField =>
  needed(name, label, {secret: true, ...rest});

const AWS_KEYS = [secret('accessKeyID', 'Access Key ID'), secret('secretAccessKey', 'Secret Access Key')];
const USER = [needed('username', 'Username'), secret('password', 'Password')];
const AZURE_APP = [
  needed('tenantID', 'Tenant ID'),
  needed('subscriptionID', 'Subscription ID'),
  needed('clientID', 'Client ID'),
  secret('clientSecret', 'Client Secret'),
];
const SERVICE_ACCOUNT = needed('serviceAccount', 'Service Account', {kind: 'file', base64: true});

/** What a preset contains, by provider. */
export const PRESET_PROVIDERS: Partial<Record<string, PresetProvider>> = {
  aks: {fields: AZURE_APP},
  alibaba: {fields: [needed('accessKeyID', 'Access Key ID'), secret('accessKeySecret', 'Access Key Secret')]},
  anexia: {fields: [secret('token', 'Token')]},
  aws: {
    fields: [
      ...AWS_KEYS,
      optional('vpcID', 'VPC ID'),
      optional('routeTableID', 'Route Table ID'),
      optional('instanceProfileName', 'Instance Profile Name'),
      optional('securityGroupID', 'Security Group ID'),
      optional('roleARN', 'Role ARN'),
    ],
  },
  azure: {
    fields: [
      ...AZURE_APP,
      optional('loadBalancerSKU', 'LoadBalancer SKU', {
        kind: 'select',
        options: [{value: 'standard', label: 'standard'}],
        description: 'If not specified default SKU "standard" will be used.',
      }),
      optional('resourceGroup', 'Resource Group'),
      optional('vnetResourceGroup', 'VNet Resource Group'),
      optional('vnet', 'VNet'),
      optional('subnet', 'Subnet'),
      optional('routeTable', 'Route Table'),
      optional('securityGroup', 'Security Group'),
    ],
  },
  baremetal: {fields: [needed('kubeconfig', 'Kubeconfig', {kind: 'file'})], wrapper: 'tinkerbell'},
  digitalocean: {fields: [secret('token', 'Token', {id: 'km-settings-preset-digitalocean-token'})]},
  eks: {fields: [...AWS_KEYS, needed('region', 'Region')]},
  gcp: {fields: [SERVICE_ACCOUNT, optional('network', 'Network'), optional('subnetwork', 'Subnetwork')]},
  gke: {fields: [SERVICE_ACCOUNT]},
  hetzner: {fields: [secret('token', 'Token')]},
  kubevirt: {
    fields: [
      needed('kubeconfig', 'Kubeconfig', {kind: 'file'}),
      optional('vpcName', 'VPC Name', {optional: true}),
      optional('subnets', 'Subnets', {
        kind: 'tags',
        optional: true,
        placeholder: 'Subnets available to Machine Deployments using this preset...',
      }),
    ],
  },
  nutanix: {
    fields: [
      ...USER,
      optional('proxyURL', 'Proxy URL'),
      needed('clusterName', 'Cluster Name'),
      optional('projectName', 'Project Name'),
      needed('csiUsername', 'CSI Username'),
      secret('csiPassword', 'CSI Password'),
      needed('csiEndpoint', 'CSI Endpoint'),
      optional('csiPort', 'CSI Port', {kind: 'port', optional: true}),
    ],
  },
  openstack: {
    credentials: [
      {
        value: 'user',
        label: 'User Credentials',
        fields: [
          ...USER,
          optional('project', 'Project', {alternative: 'projectID', optional: true}),
          optional('projectID', 'Project ID', {alternative: 'project', optional: true}),
          needed('domain', 'Domain'),
        ],
      },
      {
        value: 'application',
        label: 'Application Credentials',
        fields: [
          needed('applicationCredentialID', 'Application Credential ID'),
          secret('applicationCredentialSecret', 'Application Credential Secret'),
          optional('domain', 'Domain', {optional: true}),
        ],
      },
    ],
    fields: [
      optional('network', 'Network'),
      optional('securityGroups', 'Security Groups'),
      optional('floatingIPPool', 'Floating IP Pool'),
      optional('routerID', 'Router ID'),
      optional('subnetID', 'Subnet ID'),
    ],
  },
  vmwareclouddirector: {
    credentials: [
      {value: 'user', label: 'User Credentials', fields: USER},
      {value: 'token', label: 'API Token', fields: [secret('apiToken', 'API Token')]},
    ],
    fields: [
      needed('organization', 'Organization'),
      needed('vdc', 'VDC'),
      needed('ovdcNetworks', 'Organization VDC Networks', {
        kind: 'tags',
        placeholder: 'OVDC Networks to attach to the vApps...',
      }),
    ],
  },
  vsphere: {
    fields: [
      ...USER,
      optional('networks', 'Networks', {kind: 'tags', placeholder: 'Networks to attach to VMs...'}),
      optional('datastore', 'Datastore'),
      optional('datastoreCluster', 'Datastore Cluster'),
      optional('resourcePool', 'Resource Pool'),
      optional('basePath', 'Base Folder Path', {
        description:
          'Base folder path configures a vCenter folder path where KKP will create an individual cluster folder. ' +
          "If the value is a relative path, it's appended to root path (results in " +
          "`/<root path>/<base path>/<cluster folder to be created>`). If it's an absolute path it ignores the root " +
          'path (`/<base path>/<cluster folder to be created>`).',
      }),
    ],
  },
};

const isEmpty = (value: FieldValue): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

/** The fields to fill in. */
export function presetFields(provider: string, credentials: string): PresetField[] {
  const definition = PRESET_PROVIDERS[provider];
  const chosen = definition?.credentials?.find(({value}) => value === credentials) ?? definition?.credentials?.[0];
  return [...(chosen?.fields ?? []), ...(definition?.fields ?? [])];
}

/** Names of the fields that still need a value. */
export const missingFields = (fields: PresetField[], values: FieldValues): string[] =>
  fields
    .filter(
      ({name, required, alternative}) =>
        isEmpty(values[name]) && (required || (!!alternative && isEmpty(values[alternative]))),
    )
    .map(({name}) => name);

/** The part of the preset for one provider, as the API expects it. */
export function toProviderSpec(provider: string, credentials: string, values: FieldValues): Record<string, unknown> {
  const spec: Record<string, unknown> = {};
  for (const {name, kind, optional, base64} of presetFields(provider, credentials)) {
    const value = values[name];
    if (isEmpty(value)) {
      if (!optional) {
        spec[name] = kind === 'tags' ? [] : '';
      }
    } else {
      spec[name] = base64 && !isBase64(value as string) ? encodeBase64(value as string) : value;
    }
  }
  const wrapper = PRESET_PROVIDERS[provider]?.wrapper;
  return wrapper ? {[wrapper]: spec} : spec;
}
