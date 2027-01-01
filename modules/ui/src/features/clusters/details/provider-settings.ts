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

import type {CloudSpec} from '@/api/generated';
import {encodeBase64, isBase64} from '@/lib/base64';
import type {Provider} from '@/lib/clusters';

// The credentials of a cluster that can change after it was created.

type Values = Record<string, string>;

export interface CredentialField {
  name: string;
  label: string;
  optional?: boolean;
  secret?: boolean;
  multiline?: boolean;
  description?: string;
  /** The exact number of characters. */
  length?: number;
  /** One of the two fields is required, and the other one must be empty. */
  alternative?: string;
}

export interface CredentialForm {
  /** Name of the kind of credentials, for providers with several. */
  title: string;
  description?: string;
  fields: CredentialField[];
  /** More fields, which the user can add. */
  extra?: {label: string; description?: string; fields: CredentialField[]};
  /** Builds the settings of the provider, if they are not just the values. */
  toCloud?: (values: Values) => object;
}

const field = (name: string, label: string, options: Partial<CredentialField> = {}): CredentialField => ({
  name,
  label,
  ...options,
});
const secret = {secret: true};
const kubeconfig = field('kubeconfig', 'Kubeconfig', {multiline: true});
const userName = field('username', 'Username');
const password = field('password', 'Password', secret);
const VCD_FIELDS = [field('organization', 'Organization'), field('vdc', 'VDC')];

const single = (fields: CredentialField[], options: Partial<CredentialForm> = {}): CredentialForm[] => [
  {title: '', fields, ...options},
];

export const CREDENTIAL_FORMS: Partial<Record<Provider, CredentialForm[]>> = {
  alibaba: single([field('accessKeyID', 'Access Key ID'), field('accessKeySecret', 'Access Key Secret', secret)]),
  anexia: single([field('token', 'Token', secret)]),
  aws: single(
    [
      field('accessKeyID', 'Access Key ID', {
        secret: true,
        description: 'AWS Access Key with write access is required.',
      }),
      field('secretAccessKey', 'Secret Access Key', {
        secret: true,
        description: 'AWS Secret Access Key with write access is required.',
      }),
    ],
    {
      extra: {
        label: 'Enable Assume Role',
        fields: [
          field('assumeRoleARN', 'AssumeRole ARN', {
            description: 'Specify to use an assumed role to run the user cluster.',
          }),
          field('assumeRoleExternalID', 'AssumeRole External ID', {
            description: 'Specify to use an external ID in combination with the assumed role.',
          }),
        ],
      },
    },
  ),
  azure: single([
    field('clientID', 'Client ID', secret),
    field('clientSecret', 'Client Secret', secret),
    field('tenantID', 'Tenant ID', secret),
    field('subscriptionID', 'Subscription ID', secret),
  ]),
  baremetal: single([kubeconfig], {toCloud: values => ({tinkerbell: values})}),
  digitalocean: single([field('token', 'API Token', {secret: true, length: 64})]),
  gcp: single([field('serviceAccount', 'Service Account', {multiline: true})], {
    toCloud: ({serviceAccount = ''}) => ({
      serviceAccount: isBase64(serviceAccount) ? serviceAccount : encodeBase64(serviceAccount),
    }),
  }),
  hetzner: single([field('token', 'API Token', {secret: true, length: 64})]),
  kubevirt: single([kubeconfig]),
  nutanix: single([
    userName,
    password,
    field('proxyURL', 'Proxy URL', {optional: true}),
    field('clusterName', 'Cluster Name'),
    field('projectName', 'Project Name', {optional: true}),
  ]),
  openstack: [
    {
      title: 'User Credentials',
      description:
        'When switching from application to user credentials, ensure that you are configuring the project already in use.',
      fields: [
        userName,
        password,
        field('project', 'Project', {alternative: 'projectID'}),
        field('projectID', 'Project ID', {alternative: 'project'}),
        field('domain', 'Domain'),
      ],
    },
    {
      title: 'Application Credentials',
      fields: [
        field('applicationCredentialID', 'Application Credential ID'),
        field('applicationCredentialSecret', 'Application Credential Secret', secret),
        field('domain', 'Domain', {optional: true}),
      ],
    },
  ],
  vmwareclouddirector: [
    {
      title: 'User Credentials',
      fields: [userName, password, ...VCD_FIELDS],
      toCloud: values => ({...values, apiToken: null}),
    },
    {
      title: 'API Token',
      fields: [field('apiToken', 'API Token', secret), ...VCD_FIELDS],
      toCloud: values => ({...values, username: null, password: null}),
    },
  ],
  vsphere: single([userName, password], {
    extra: {
      label: 'Use dedicated credentials to provision vSphere resources',
      description:
        'They manage resources like tags, folders and networks. The credentials above are then only for the external CCM and the CSI driver.',
      fields: [
        field('infraManagementUsername', 'Infrastructure Management Username'),
        field('infraManagementPassword', 'Infrastructure Management Password', secret),
      ],
    },
    toCloud: ({username, password, infraManagementUsername, infraManagementPassword}) => ({
      username,
      password,
      infraManagementUser: infraManagementUsername
        ? {username: infraManagementUsername, password: infraManagementPassword}
        : null,
    }),
  }),
};

export const fieldsOf = ({fields, extra}: CredentialForm, withExtra: boolean): CredentialField[] =>
  withExtra && extra ? [...fields, ...extra.fields] : fields;

/** Messages by field. Empty when everything is fine. */
export function credentialErrors(fields: CredentialField[], values: Values): Values {
  const errors: Values = {};
  for (const {name, optional, length, alternative} of fields) {
    const value = values[name] ?? '';
    if (!value && !optional && !(alternative && values[alternative])) {
      errors[name] = 'Required';
    } else if (value && length && value.length !== length) {
      errors[name] = `Tokens must be exactly ${length} characters long.`;
    }
  }
  return errors;
}

/** The settings for the update of a cluster. Null removes the old value of an empty field. */
export function toCloudSpec(
  provider: Provider,
  form: CredentialForm,
  fields: CredentialField[],
  values: Values,
): CloudSpec {
  const own = form.toCloud
    ? form.toCloud(Object.fromEntries(fields.map(({name}) => [name, values[name] ?? ''])))
    : Object.fromEntries(fields.map(({name}) => [name, values[name] || null]));
  return {[provider]: own};
}
