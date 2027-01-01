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

import type {PageLoader} from '@/lib/lazy-page';

/** Pages for clusters, below a project. The addresses are the ones of the classic UI. */
export const CLUSTER_PAGES: Record<string, PageLoader> = {
  clusters: async () => ({Component: (await import('./list/clusters')).ClustersPage}),
  'clusters/:clusterID': async () => ({Component: (await import('./details/page')).ClusterDetailsPage}),
  'clusters/:clusterID/terminal': async () => ({Component: (await import('./terminal/page')).TerminalPage}),
  'clusters/:clusterID/md/:machineDeploymentID': async () => ({
    Component: (await import('./nodes/machine-deployment')).MachineDeploymentPage,
  }),
  externalclusters: async () => ({Component: (await import('./list/external-clusters')).ExternalClustersPage}),
  // Pages of external and KubeOne clusters are below "clusters" in the classic UI as well.
  'clusters/externalclusters/:clusterID': async () => ({
    Component: (await import('./external/details')).ExternalClusterPage,
  }),
  'clusters/externalclusters/:clusterID/md/:machineDeploymentID': async () => ({
    Component: (await import('./external/machine-deployment')).ExternalMachineDeploymentPage,
  }),
  kubeoneclusters: async () => ({Component: (await import('./list/kubeone-clusters')).KubeOneClustersPage}),
  'clusters/kubeoneclusters/:clusterID': async () => ({
    Component: (await import('./kubeone/details')).KubeOneClusterPage,
  }),
  'clusters/kubeoneclusters/:clusterID/md/:machineDeploymentID': async () => ({
    Component: (await import('./kubeone/machine-deployment')).KubeOneMachineDeploymentPage,
  }),
  wizard: async () => ({Component: (await import('./wizard/page')).WizardPage}),
  'external-cluster-wizard': async () => ({Component: (await import('./external/wizard')).ExternalClusterWizardPage}),
  'kubeone-wizard': async () => ({Component: (await import('./kubeone/wizard')).KubeOneWizardPage}),
};
