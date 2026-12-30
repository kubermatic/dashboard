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

import type {KeyValuePair} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {useFormContext} from 'react-hook-form';
import {z} from 'zod';
import {
  listAlibabaInstanceTypesNoCredentialsV2,
  listAlibabaVSwitchesNoCredentialsV2,
  listAlibabaZonesNoCredentialsV2,
  listProjectAlibabaInstanceTypes,
  listProjectAlibabaVSwitches,
  listProjectAlibabaZones,
  type AlibabaCloudSpec,
  type AlibabaInstanceType,
} from '@/api/generated';
import {NumberField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {labelErrors, toLabels, toPairs, toTexts} from '@/lib/labels';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {LookupField, PairsField, SuggestField, sizeLabel} from './lookup-field';
import {defineProvider} from './types';

const DISK_TYPES = ['cloud', 'cloud_efficiency', 'cloud_ssd', 'cloud_essd', 'san_ssd', 'san_efficiency'];
const MIN = 10;
const MAX = 16_000;

const clusterSchema = z.object({accessKeyID: required, accessKeySecret: required});
const nodeSchema = z.object({
  instanceType: required,
  diskSize: integer(MIN, MAX),
  diskType: required,
  internetMaxBandwidthOut: integer(MIN, MAX),
  vSwitchID: required,
  zoneID: required,
  labels: z.custom<KeyValuePair[]>(pairs => !labelErrors(pairs as KeyValuePair[])),
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset} = useCloud();
  const field = {control, secret: true, required: !preset, disabled: !!preset};
  return (
    <>
      <TextField {...field} name="cloud.accessKeyID" label="Access Key ID" />
      <TextField {...field} name="cloud.accessKeySecret" label="Access Key Secret" />
    </>
  );
}

/** What all lookups need. */
function useSource() {
  const {datacenter, spec} = useCloud<AlibabaCloudSpec>();
  const region = {Region: datacenter.spec?.alibaba?.region};
  return {
    credentials: {AccessKeyID: spec.accessKeyID, AccessKeySecret: spec.accessKeySecret},
    headers: region,
    clusterHeaders: region,
  };
}

function useInstanceTypes() {
  const {datacenter} = useCloud();
  const source = useSource();
  return useProviderOptions<AlibabaInstanceType[]>('alibaba instance types', {
    ...source,
    project: listProjectAlibabaInstanceTypes,
    cluster: listAlibabaInstanceTypesNoCredentialsV2,
    headers: {...source.headers, DatacenterName: datacenter.metadata?.name},
  });
}

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const source = useSource();
  const instanceTypes = useInstanceTypes();
  const zones = useProviderOptions<{id?: string}[]>('alibaba zones', {
    ...source,
    project: listProjectAlibabaZones,
    cluster: listAlibabaZonesNoCredentialsV2,
  });
  const vSwitches = useProviderOptions<{id?: string}[]>('alibaba vswitches', {
    ...source,
    project: listProjectAlibabaVSwitches,
    cluster: listAlibabaVSwitchesNoCredentialsV2,
  });

  const cheapest = sortBy(
    sortBy(instanceTypes.data, type => type.memorySize),
    type => type.cpuCoreCount,
  )[0];
  const zoneIds = sortBy(zones.data, ({id}) => id).map(({id = ''}) => id);
  const vSwitchIds = sortBy(vSwitches.data, ({id}) => id).map(({id = ''}) => id);
  return (
    <>
      <SelectField
        control={control}
        name="nodes.cloud.diskType"
        label="Disk Type"
        required
        options={toOptions(DISK_TYPES)}
      />
      <NumberField
        control={control}
        name="nodes.cloud.diskSize"
        label="Disk Size in GB"
        required
        integer
        min={MIN}
        max={MAX}
      />
      <LookupField
        control={control}
        name="nodes.cloud.instanceType"
        label="Instance Type"
        required
        lookup={instanceTypes}
        options={sortBy(instanceTypes.data, ({id}) => id).map(({id = '', cpuCoreCount, memorySize, gpuCoreCount}) => ({
          value: id,
          label: sizeLabel(id, cpuCoreCount, memorySize, gpuCoreCount ? `${gpuCoreCount} GPU` : undefined),
        }))}
        fallback={cheapest?.id}
      />
      <SuggestField
        control={control}
        name="nodes.cloud.vSwitchID"
        label="VSwitch ID"
        required
        lookup={vSwitches}
        options={vSwitchIds}
        fallback={vSwitchIds[0]}
      />
      <NumberField
        control={control}
        name="nodes.cloud.internetMaxBandwidthOut"
        label="Internet Max Bandwidth Out"
        required
        integer
        min={MIN}
        max={MAX}
      />
      <LookupField
        control={control}
        name="nodes.cloud.zoneID"
        label="Zone ID"
        required
        lookup={zones}
        options={toOptions(zoneIds)}
        fallback={zoneIds[0]}
      />
      <PairsField
        control={control}
        name="nodes.cloud.labels"
        label="Provider Labels"
        addLabel="Add Provider Label"
        validate={labelErrors}
      />
    </>
  );
}

export const alibaba = defineProvider<'alibaba', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {accessKeyID: '', accessKeySecret: ''},
    Fields: ClusterFields,
    toSpec: values => values,
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      instanceType: spec?.instanceType ?? '',
      diskSize: Number(spec?.diskSize ?? 40),
      diskType: spec?.diskType || DISK_TYPES[0]!,
      internetMaxBandwidthOut: Number(spec?.internetMaxBandwidthOut ?? 10),
      vSwitchID: spec?.vSwitchID ?? '',
      zoneID: spec?.zoneID ?? '',
      labels: toPairs(spec?.labels),
    }),
    Fields: NodeFields,
    toSpec: ({diskSize, internetMaxBandwidthOut, labels, ...values}) => ({
      ...values,
      // The API wants texts here.
      diskSize: `${diskSize}`,
      internetMaxBandwidthOut: `${internetMaxBandwidthOut}`,
      labels: toLabels(labels),
    }),
    summary: spec => [
      ['Instance Type', spec.instanceType],
      ['Disk Size', spec.diskSize && `${spec.diskSize} GB`],
      ['Disk Type', spec.diskType],
      ['vSwitch ID', spec.vSwitchID],
      ['Internet Max Bandwidth Out', spec.internetMaxBandwidthOut],
      ['Zone ID', spec.zoneID],
      ['Provider Labels', toTexts(spec.labels)],
    ],
    useQuotaPayload: ({instanceType, diskSize}) => {
      const selected = useInstanceTypes().data?.find(({id}) => id === instanceType);
      return selected && {diskSizeGB: diskSize, alibabaInstanceType: selected};
    },
  },
});
