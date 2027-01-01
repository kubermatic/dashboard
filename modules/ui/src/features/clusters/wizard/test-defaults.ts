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
import type {Cluster} from '@/api/generated';
import type {Provider} from '@/lib/clusters';

/** The defaults for new clusters that the API returned while the requests in test/recordings were recorded. */
export const defaultCluster = (provider: Provider): Cluster =>
  ({
    name: '',
    spec: {
      version: '1.33.4',
      exposeStrategy: 'NodePort',
      cloud: {dc: `dc-${provider}`, providerName: provider, [provider]: {}},
      cniPlugin: {type: 'cilium', version: '1.17.7'},
      containerRuntime: 'containerd',
      clusterNetwork: {
        ipFamily: 'IPv4',
        pods: {cidrBlocks: ['172.25.0.0/16']},
        services: {cidrBlocks: ['10.240.16.0/20']},
        nodeCidrMaskSizeIPv4: 24,
        proxyMode: 'ebpf',
        nodeLocalDNSCacheEnabled: true,
        konnectivityEnabled: true,
        tunnelingAgentIP: '100.64.30.10',
      },
    },
  }) as unknown as Cluster;
