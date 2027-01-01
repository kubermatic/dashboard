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
import type {Body, KubeOneCloudSpec} from '@/api/generated';
import {requiredYaml} from '@/components/yaml-field';
import {encodeBase64} from '@/lib/base64';
import {required} from '@/lib/validation';
import {encoded, type Rules} from '../external/requests';

export interface CredentialField {
  name: string;
  label: string;
  /** Is hidden while typing and in the summary. */
  secret?: boolean;
  multiline?: boolean;
}

interface KubeOneProvider {
  fields: CredentialField[];
  /** There are no presets for this provider yet. */
  noPreset?: boolean;
}

/** The providers of KubeOne clusters, with the credentials that the cluster was created with. */
export const KUBEONE_PROVIDERS = {
  aws: {
    fields: [
      {name: 'accessKeyID', label: 'Access Key ID', secret: true},
      {name: 'secretAccessKey', label: 'Secret Access Key', secret: true},
    ],
  },
  azure: {
    fields: [
      {name: 'clientID', label: 'Client ID', secret: true},
      {name: 'clientSecret', label: 'Client Secret', secret: true},
      {name: 'subscriptionID', label: 'Subscription ID', secret: true},
      {name: 'tenantID', label: 'Tenant ID', secret: true},
    ],
  },
  digitalocean: {fields: [{name: 'token', label: 'Token', secret: true}]},
  gcp: {fields: [{name: 'serviceAccount', label: 'Service Account', secret: true, multiline: true}]},
  hetzner: {fields: [{name: 'token', label: 'Token', secret: true}]},
  openstack: {
    noPreset: true,
    fields: [
      {name: 'authURL', label: 'AuthURL'},
      {name: 'username', label: 'Username'},
      {name: 'password', label: 'Password', secret: true},
      {name: 'domain', label: 'Domain'},
      {name: 'project', label: 'Project Name'},
      {name: 'projectID', label: 'Project ID'},
      {name: 'region', label: 'Region'},
    ],
  },
  vsphere: {
    noPreset: true,
    fields: [
      {name: 'username', label: 'Username'},
      {name: 'password', label: 'Password', secret: true},
      {name: 'server', label: 'Server URL'},
    ],
  },
} as const satisfies Partial<Record<keyof KubeOneCloudSpec, KubeOneProvider>>;

export type KubeOneProviderName = keyof typeof KUBEONE_PROVIDERS;

export const providerForm = (provider: KubeOneProviderName): KubeOneProvider => KUBEONE_PROVIDERS[provider];

export interface KubeOneValues {
  provider: KubeOneProviderName | '';
  manifest: string;
  privateKey: string;
  passphrase: string;
  preset: string;
  credentials: Record<string, string>;
}

export const NEW_KUBEONE: KubeOneValues = {
  provider: '',
  manifest: '',
  privateKey: '',
  passphrase: '',
  preset: '',
  credentials: {},
};

export const CLUSTER_RULES: Rules = {manifest: requiredYaml, privateKey: required};

const HETZNER_TOKEN = 64;

export function kubeOneCredentialRules({provider, preset}: KubeOneValues): Rules {
  if (!provider || preset) {
    return {};
  }
  const rule =
    provider === 'hetzner'
      ? z.string('Required').min(1, 'Required').length(HETZNER_TOKEN, 'Tokens must be exactly 64 characters long.')
      : z.string('Required').min(1, 'Required');
  return Object.fromEntries(providerForm(provider).fields.map(({name}) => [`credentials.${name}`, rule]));
}

export const kubeOneRules = (values: KubeOneValues): Rules => ({...CLUSTER_RULES, ...kubeOneCredentialRules(values)});

export function kubeOneBody({provider, preset, credentials, ...values}: KubeOneValues): Body {
  const {manifest, privateKey, passphrase} = values;
  // The API only accepts an encoded service account.
  const {serviceAccount} = credentials;
  const cloud = {...credentials, ...(serviceAccount && {serviceAccount: encoded(serviceAccount.trim())})};
  return {
    cloud: {
      kubeOne: {
        manifest: encodeBase64(manifest),
        sshKey: {
          privateKey: encoded(privateKey),
          ...(passphrase && {passphrase}),
        },
        // The API takes the provider from the manifest.
        cloudSpec: {[provider]: preset ? {} : cloud},
      },
    },
  };
}
