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
import {zodResolver} from '@hookform/resolvers/zod';
import type {Resolver} from 'react-hook-form';
import {z} from 'zod';
import type {
  Application,
  Cluster,
  ClusterTemplate,
  CloudSpec,
  CreateClusterSpec,
  NetworkRanges,
  SshKey,
} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {nodesSchema, toNodeDeployment, type NodesValues} from '../nodes/model';
import {PROVIDER_FORMS} from '../providers';
import type {SpecRules} from '../spec/rules';
import {DUAL_STACK, hasNodePortRanges, specSchema, toCluster, type SpecValues} from '../spec/values';

export interface WizardValues {
  provider: Provider;
  datacenter: string;
  /** Defaults of the datacenter, or the cluster of a template. What the form does not know is sent back as it is. */
  base: Cluster;
  cluster: SpecValues;
  sshKeys: SshKey[];
  /** Name of the preset. Empty when the user enters credentials. */
  preset: string;
  /** Settings of the provider. */
  cloud: object;
  nodes: NodesValues;
  applications: Application[];
}

/** The request for a new cluster. */
export function toCreateCluster(values: WizardValues): CreateClusterSpec {
  const {provider, datacenter, base, preset, applications} = values;
  const {name, labels, annotations, spec} = toCluster(values.cluster, base);
  const cloud = {
    ...(base.spec?.cloud?.[provider as keyof CloudSpec] as object | undefined),
    ...cloudSpecOf(values),
  };
  const nodePortsAllowedIPRanges: NetworkRanges = {cidrBlocks: values.cluster.nodePortRanges};
  return {
    cluster: {
      name,
      labels,
      annotations,
      credential: preset,
      spec: {
        ...spec,
        cloud: {
          dc: datacenter,
          providerName: provider,
          [provider]: hasNodePortRanges(provider) ? {...cloud, nodePortsAllowedIPRanges} : cloud,
        },
      },
    },
    nodeDeployment: toNodeDeployment(values.nodes, provider, cloud),
    applications,
    ...(values.cluster.encryption && {encryptionAtRest: {key: values.cluster.encryptionKey}}),
  };
}

/** The settings of the provider, as in the request. */
export const cloudSpecOf = ({provider, cloud}: Pick<WizardValues, 'provider' | 'cloud'>): object =>
  (PROVIDER_FORMS[provider]?.cluster.toSpec(cloud) as object | undefined) ?? {};

/** Checks the form. What the provider needs depends on whether a preset is selected. */
export function wizardResolver(provider: Provider, rules: SpecRules): Resolver<WizardValues> {
  const form = PROVIDER_FORMS[provider]?.cluster;
  const cluster = specSchema({
    minNameLength: 5,
    restrictedLabels: rules.restrictedLabels,
    restrictedAnnotations: [...rules.hiddenAnnotations, ...rules.protectedAnnotations],
  });
  const nodes = nodesSchema(provider);

  return (values, context, options) => {
    const cloudSchema = values.preset ? form?.presetSchema : form?.schema;
    const cloud = z.custom<object>().superRefine((entered, {addIssue}) => {
      for (const {path, message} of cloudSchema?.safeParse(entered).error?.issues ?? []) {
        addIssue({code: 'custom', path, message});
      }
      const errors = form?.validate?.(entered, {dualStack: values.cluster.ipFamily === DUAL_STACK}) ?? {};
      for (const [field, message] of Object.entries(errors)) {
        if (message) {
          addIssue({code: 'custom', path: [field], message: String(message)});
        }
      }
    });
    // The rest of the values needs no checks.
    const schema = z.object({cluster, nodes, cloud}) as unknown as z.ZodType<WizardValues, WizardValues>;
    return zodResolver(schema)(values, context, options);
  };
}

/** Settings that the user can combine with a preset, or that a field fills in by itself. */
const BESIDE_PRESET: Partial<Record<Provider, string[]>> = {
  kubevirt: ['vpcName'],
  openstack: [
    'floatingIPRequired',
    'appliedPreset',
    'enableIngressHostname',
    'ingressHostnameSuffix',
    'loadBalancerClasses',
  ],
  vmwareclouddirector: ['csiDisabled'],
};

/** The settings of the provider without what depends on a preset or replaces one. */
export function withoutCredentials(provider: Provider, cloud: object): object {
  const kept = Object.entries(cloud).filter(([key]) => BESIDE_PRESET[provider]?.includes(key));
  return {...PROVIDER_FORMS[provider]?.cluster.defaults, ...Object.fromEntries(kept)};
}

/** Whether the user has entered credentials. A preset cannot be selected then. */
export function hasCredentials(provider: Provider, cloud: object): boolean {
  const rest = withoutCredentials(provider, cloud) as Record<string, unknown>;
  return Object.entries(cloud).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(rest[key]));
}

// The API stores requests and the name of the preset in the annotations of a template. A new cluster gets its own.
const TEMPLATE_ANNOTATIONS = [
  'kubermatic.io/initial-application-installations-request',
  'kubermatic.io/initial-machinedeployment-request',
  'kubectl.kubernetes.io/last-applied-configuration',
  'presetName',
  'user',
];

/** The cluster of a template, as the defaults for a new one. */
export function templateCluster({name, cluster = {}}: ClusterTemplate, prefix: string): Cluster {
  const annotations = Object.entries(cluster.annotations ?? {}).filter(([key]) => !TEMPLATE_ANNOTATIONS.includes(key));
  return {...cluster, name: `${prefix}-${name}`, annotations: Object.fromEntries(annotations)};
}

/** The applications of a template. Nothing is installed yet, even if the template says so. */
export const templateApplications = ({applications = []}: ClusterTemplate): Application[] =>
  applications.map(application => ({
    ...application,
    creationTimestamp: undefined,
    // Set in the step for the nodes, and hidden in the list of applications.
    ...(application.spec?.applicationRef?.name === 'cluster-autoscaler' && {
      labels: {...application.labels, 'apps.kubermatic.k8c.io/managed-by': 'kkp'},
    }),
  }));

export type WizardMode =
  'create-user-cluster' | 'create-cluster-template' | 'edit-cluster-template' | 'customize-cluster-template';

interface ModeTexts {
  title: string;
  /** Creates a cluster, or saves the template. */
  primary: string;
  /** Always saves a new template. */
  secondary: string;
  savesTemplate?: boolean;
}

export const MODES: Record<WizardMode, ModeTexts> = {
  'create-user-cluster': {title: 'Create Cluster', primary: 'Create Cluster', secondary: 'Save Cluster Template'},
  'create-cluster-template': {
    title: 'Create Cluster Template',
    primary: 'Save Template',
    secondary: 'Save Template and Create Cluster',
    savesTemplate: true,
  },
  'edit-cluster-template': {
    title: 'Edit Cluster Template',
    primary: 'Save Changes to Template',
    secondary: 'Save as New Template',
    savesTemplate: true,
  },
  'customize-cluster-template': {
    title: 'Customize Cluster Template',
    primary: 'Create Cluster from Customized Template',
    secondary: 'Save as New Template',
  },
};
