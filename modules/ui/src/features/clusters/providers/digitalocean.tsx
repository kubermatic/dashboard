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
  listDigitaloceanSizesNoCredentialsV2,
  listProjectDigitaloceanSizes,
  type DigitaloceanCloudSpec,
  type DigitaloceanSize,
  type DigitaloceanSizeList,
} from '@/api/generated';
import {CheckField, TagsField, TextField} from '@/components/form-fields';
import {required} from '@/lib/validation';
import {useCloud, useProviderOptions} from './cloud';
import {LookupField} from './lookup-field';
import {defineProvider} from './types';

const clusterSchema = z.object({token: required});
const nodeSchema = z.object({
  size: required,
  backups: z.boolean(),
  monitoring: z.boolean(),
  tags: z.array(z.string()),
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset} = useCloud();
  return <TextField control={control} name="cloud.token" label="Token" secret required={!preset} disabled={!!preset} />;
}

function useSizes() {
  const {datacenter, spec} = useCloud<DigitaloceanCloudSpec>();
  return useProviderOptions<DigitaloceanSizeList>('digitalocean sizes', {
    project: listProjectDigitaloceanSizes,
    cluster: listDigitaloceanSizesNoCredentialsV2,
    credentials: {DoToken: spec.token},
    headers: {DatacenterName: datacenter.metadata?.name},
  });
}

const toOption = ({slug = '', memory = 0, vcpus, price_monthly}: DigitaloceanSize, group: string) => ({
  value: slug,
  label: `${slug} (${memory / 1024} GB RAM, ${vcpus} CPU${vcpus === 1 ? '' : 's'}, $${price_monthly} per month)`,
  group,
});

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const sizes = useSizes();
  const {optimized, standard} = sizes.data ?? {};
  return (
    <>
      <div id="km-digitalocean-node-sizes">
        <LookupField
          control={control}
          name="nodes.cloud.size"
          label="Node Size"
          required
          lookup={sizes}
          options={[
            ...(optimized ?? []).map(size => toOption(size, 'Optimized Droplets')),
            ...(standard ?? []).map(size => toOption(size, 'Standard Droplets')),
          ]}
          fallback={standard?.[0]?.slug}
        />
      </div>
      <CheckField control={control} name="nodes.cloud.backups" id="backups" label="etcd Backups" />
      <CheckField control={control} name="nodes.cloud.monitoring" id="monitoring" label="Monitoring" />
      <TagsField control={control} name="nodes.cloud.tags" label="Provider Tags" placeholder="Add tag..." />
    </>
  );
}

export const digitalocean = defineProvider<'digitalocean', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {token: ''},
    Fields: ClusterFields,
    toSpec: ({token}) => ({token}),
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      size: spec?.size ?? '',
      backups: spec?.backups ?? false,
      monitoring: spec?.monitoring ?? false,
      tags: spec?.tags ?? [],
    }),
    Fields: NodeFields,
    toSpec: values => values,
    summary: ({size, backups, monitoring, tags}) => [
      ['Node Size', size],
      ['etcd Backups', backups || undefined],
      ['Monitoring', monitoring || undefined],
      ['Provider Tags', tags],
    ],
    useQuotaPayload: ({size}) => {
      const {data} = useSizes();
      const selected = [...(data?.optimized ?? []), ...(data?.standard ?? [])].find(({slug}) => slug === size);
      return selected && {doSize: selected};
    },
  },
});
