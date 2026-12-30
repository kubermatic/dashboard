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

import type {ReactNode} from 'react';
import {useFormContext} from 'react-hook-form';
import {z} from 'zod';
import {
  listProjectHetznerSizes,
  listHetznerSizesNoCredentialsV2,
  type HetznerCloudSpec,
  type HetznerSize,
  type HetznerSizeList,
} from '@/api/generated';
import {TextField} from '@/components/form-fields';
import {required} from '@/lib/validation';
import {useCloud, useLookup} from './cloud';
import {LookupField, sizeLabel} from './lookup-field';
import {defineProvider} from './types';

const clusterSchema = z.object({
  token: required.length(64, 'Tokens must be exactly 64 characters long.'),
  network: z.string(),
});
const nodeSchema = z.object({type: required});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset, datacenter} = useCloud();
  return (
    <>
      <TextField control={control} name="cloud.token" label="Token" secret required={!preset} disabled={!!preset} />
      <TextField
        control={control}
        name="cloud.network"
        label="Network"
        disabled={!!preset}
        placeholder={datacenter.spec?.hetzner?.network}
      />
    </>
  );
}

function useSizes() {
  const {projectId, clusterId, datacenter, preset, spec} = useCloud<HetznerCloudSpec>();
  const path = {project_id: projectId};
  const headers = {DatacenterName: datacenter.metadata?.name, Credential: preset?.name, HetznerToken: spec.token};
  return useLookup<HetznerSizeList>(
    ['hetzner', 'sizes', clusterId ?? headers],
    clusterId
      ? options => listHetznerSizesNoCredentialsV2({path: {...path, cluster_id: clusterId}, ...options})
      : preset || spec.token
        ? options => listProjectHetznerSizes({path, headers, ...options})
        : undefined,
  );
}

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const sizes = useSizes();
  const options = (['standard', 'dedicated'] as const).flatMap(kind =>
    (sizes.data?.[kind] ?? []).map(({name = '', cores, memory}: HetznerSize) => ({
      value: name,
      label: sizeLabel(name, cores, memory),
      group: kind === 'standard' ? 'Standard' : 'Dedicated',
    })),
  );
  return (
    <LookupField
      control={control}
      name="nodes.cloud.type"
      label="Node Type"
      required
      lookup={sizes}
      options={options}
      fallback={sizes.data?.standard?.[0]?.name}
    />
  );
}

export const hetzner = defineProvider<'hetzner', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {token: '', network: ''},
    Fields: ClusterFields,
    toSpec: ({token, network}) => ({token, network}),
    summary: ({network}) => [['Network', network]],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({type: spec?.type ?? ''}),
    Fields: NodeFields,
    // Machines have to be in the network of the cluster.
    toSpec: ({type}, cloud) => ({type, network: (cloud as HetznerCloudSpec).network ?? ''}),
    summary: ({type, network}) => [
      ['Node Type', type],
      ['Network', network],
    ],
    useQuotaPayload: ({type}) => {
      const {data} = useSizes();
      const size = [...(data?.dedicated ?? []), ...(data?.standard ?? [])].find(({name}) => name === type);
      return size && {hetznerSize: size};
    },
  },
});
