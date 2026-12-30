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

import type {StatusBadgeProps} from '@kubermatic/ui-kit';
import type {CloudSpec, Cluster, ClusterHealth, ExternalCluster} from '@/api/generated';

const PROVIDERS = {
  alibaba: 'Alibaba',
  anexia: 'Anexia',
  aws: 'AWS',
  azure: 'Azure',
  baremetal: 'Baremetal',
  bringyourown: 'kubeAdm',
  digitalocean: 'DigitalOcean',
  edge: 'Edge',
  gcp: 'Google Cloud',
  hetzner: 'Hetzner',
  kubevirt: 'KubeVirt',
  nutanix: 'Nutanix',
  openstack: 'Openstack',
  vmwareclouddirector: 'VMware Cloud Director',
  vsphere: 'VSphere',
} as const satisfies Partial<Record<keyof CloudSpec, string>>;

const EXTERNAL_PROVIDERS = {
  aks: 'AKS',
  bringYourOwn: 'Custom',
  eks: 'EKS',
  gke: 'GKE',
  kubeOne: 'KubeOne',
} as const satisfies Record<keyof NonNullable<ExternalCluster['cloud']>, string>;

export type Provider = keyof typeof PROVIDERS;
export const PROVIDER_KEYS = Object.keys(PROVIDERS) as Provider[];
export type ExternalProvider = keyof typeof EXTERNAL_PROVIDERS;

export interface Status {
  tone: NonNullable<StatusBadgeProps['tone']>;
  text: string;
}

const find = <T extends object>(names: T, cloud: object = {}): keyof T | undefined =>
  (Object.keys(names) as (keyof T)[]).find(name => cloud[name as keyof typeof cloud]);

export const getProvider = (cluster: Cluster): Provider | undefined => find(PROVIDERS, cluster.spec?.cloud);
export const getExternalProvider = (cluster: ExternalCluster): ExternalProvider | undefined =>
  find(EXTERNAL_PROVIDERS, cluster.cloud);

export function providerName(provider?: string): string {
  return PROVIDERS[provider as Provider] ?? EXTERNAL_PROVIDERS[provider as ExternalProvider] ?? provider ?? 'Unknown';
}

export function isHealthy(cluster: Cluster, health?: ClusterHealth): boolean {
  if (!health) {
    return false;
  }
  const parts = [
    health.apiserver,
    health.controller,
    health.etcd,
    health.scheduler,
    health.cloudProviderInfrastructure,
    health.userClusterControllerManager,
  ];
  // Edge clusters have no machine controller.
  if (getProvider(cluster) !== 'edge') {
    parts.push(health.machineController);
  }
  return parts.every(part => part === 'HealthStatusUp');
}

export function clusterStatus(cluster: Cluster, health?: ClusterHealth): Status {
  if (cluster.deletionTimestamp) {
    return {tone: 'error', text: 'Deleting'};
  }
  return isHealthy(cluster, health) ? {tone: 'success', text: 'Running'} : {tone: 'pending', text: 'Provisioning'};
}

const EXTERNAL_TONES: Record<string, Status['tone']> = {
  Deleting: 'error',
  Provisioning: 'pending',
  Reconciling: 'pending',
  ReconcilingMigrate: 'pending',
  ReconcilingUpgrade: 'pending',
  Running: 'success',
  Starting: 'pending',
  Stopping: 'pending',
  Warning: 'warning',
};

export function externalClusterStatus(cluster: ExternalCluster): Status {
  const text = cluster.status?.state || 'Unknown';
  return {tone: EXTERNAL_TONES[text] ?? (text.endsWith('Error') ? 'error' : 'neutral'), text};
}

/** A custom cluster in an error state cannot be reached, so there is nothing to open. */
export function canOpenExternalCluster(cluster: ExternalCluster): boolean {
  return getExternalProvider(cluster) !== 'bringYourOwn' || cluster.status?.state !== 'Error';
}

/** A notice for providers that will be removed. */
export const deprecation = (provider?: string): string | undefined =>
  provider === 'anexia'
    ? 'Anexia has been deprecated in KKP 2.30 and is planned to be removed. Please plan your migration to a supported ' +
      'provider to ensure continued service.'
    : undefined;
