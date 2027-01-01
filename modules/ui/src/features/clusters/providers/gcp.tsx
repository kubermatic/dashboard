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
import {useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listGcpDiskTypesNoCredentialsV2,
  listGcpSizesNoCredentialsV2,
  listGcpZonesNoCredentialsV2,
  listProjectGcpDiskTypes,
  listProjectGcpNetworks,
  listProjectGcpSubnetworks,
  listProjectGcpZones,
  type GcpCloudSpec,
  type GcpDiskType,
  type GcpMachineSize,
  type GcpNetwork,
  type GcpSubnetwork,
} from '@/api/generated';
import {client} from '@/api/generated/client.gen';
import {CheckField, NumberField, TagsField, TextField, toOptions} from '@/components/form-fields';
import {encodeBase64, isBase64} from '@/lib/base64';
import {labelErrors, toLabels, toPairs, toTexts} from '@/lib/labels';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {LookupField, PairsField, sizeLabel} from './lookup-field';
import {defineProvider} from './types';

const DEFAULT_DISK_TYPE = 'pd-standard';

const clusterSchema = z.object({serviceAccount: required, network: z.string(), subnetwork: z.string()});
const nodeSchema = z.object({
  diskSize: integer(1),
  diskType: required,
  zone: required,
  machineType: required,
  preemptible: z.boolean(),
  labels: z.custom<KeyValuePair[]>(pairs => !labelErrors(pairs as KeyValuePair[])),
  tags: z.array(z.string()),
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

const useCredentials = () => ({ServiceAccount: useCloud<GcpCloudSpec>().spec.serviceAccount});

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset, dualStack, spec} = useCloud<GcpCloudSpec>();
  const credentials = useCredentials();
  // A preset does not say whether its network supports both IP families.
  const enabled = !preset || dualStack;

  const networks = useProviderOptions<GcpNetwork[]>('gcp networks', {
    project: listProjectGcpNetworks,
    credentials,
    enabled,
  });
  const subnetworks = useProviderOptions<GcpSubnetwork[]>('gcp subnetworks', {
    project: listProjectGcpSubnetworks,
    credentials,
    headers: {Network: spec.network},
    enabled: enabled && !!spec.network,
  });
  const usable = (subnetworks.data ?? []).filter(({ipFamily}) => !dualStack || ipFamily === 'IPv4+IPv6');

  const toNetworkOptions = (list?: {name?: string; path?: string}[]) =>
    sortBy(list, ({name}) => name).map(({name = '', path = ''}) => ({value: path, label: name}));
  const networkField = {
    control,
    required: dualStack,
    fallback: '',
    description: preset || spec.serviceAccount ? undefined : 'Please enter your credentials first.',
  };
  return (
    <>
      <TextField
        control={control}
        name="cloud.serviceAccount"
        label="Service Account"
        multiline
        required={!preset}
        disabled={!!preset}
      />
      <LookupField
        {...networkField}
        name="cloud.network"
        label="Network"
        disabled={!enabled}
        lookup={networks}
        options={toNetworkOptions(networks.data)}
      />
      <LookupField
        {...networkField}
        name="cloud.subnetwork"
        label="Subnetwork"
        disabled={!enabled || !spec.network}
        lookup={subnetworks}
        options={toNetworkOptions(usable)}
      />
    </>
  );
}

function useMachineTypes(zone: string) {
  return useProviderOptions<GcpMachineSize[]>('gcp machine types', {
    // The path of listProjectGcpvmSizes in the API specification does not exist.
    project: options => client.get({url: '/api/v2/projects/{project_id}/providers/gcp/sizes', ...options}),
    cluster: listGcpSizesNoCredentialsV2,
    credentials: useCredentials(),
    headers: {Zone: zone},
    clusterHeaders: {Zone: zone},
    enabled: !!zone,
  });
}

function NodeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const {datacenter} = useCloud();
  const credentials = useCredentials();
  const zone = useWatch({control, name: 'nodes.cloud.zone'});

  const zones = useProviderOptions<{name?: string}[]>('gcp zones', {
    project: listProjectGcpZones,
    cluster: listGcpZonesNoCredentialsV2,
    credentials,
  });
  const diskTypes = useProviderOptions<GcpDiskType[]>('gcp disk types', {
    project: listProjectGcpDiskTypes,
    cluster: listGcpDiskTypesNoCredentialsV2,
    credentials,
    headers: {Zone: zone, DatacenterName: datacenter.metadata?.name},
    clusterHeaders: {Zone: zone},
    enabled: !!zone,
  });
  const machineTypes = useMachineTypes(zone);

  const zoneNames = sortBy(zones.data, ({name}) => name).map(({name = ''}) => name);
  const sortedDiskTypes = sortBy(diskTypes.data, ({name}) => name);
  const sortedMachineTypes = sortBy(machineTypes.data, ({name}) => name);
  const cheapest = sortBy(
    sortBy(sortedMachineTypes, ({memory}) => memory),
    ({vcpus}) => vcpus,
  )[0];
  return (
    <>
      <NumberField control={control} name="nodes.cloud.diskSize" label="Disk Size in GB" required integer min={1} />
      <LookupField
        control={control}
        name="nodes.cloud.zone"
        label="Zone"
        required
        lookup={zones}
        options={toOptions(zoneNames)}
        fallback={zoneNames[0]}
      />
      <LookupField
        control={control}
        name="nodes.cloud.diskType"
        label="Disk Type"
        required
        lookup={diskTypes}
        options={sortedDiskTypes.map(({name = '', description}) => ({value: name, label: `${name} (${description})`}))}
        fallback={(sortedDiskTypes.find(({name}) => name === DEFAULT_DISK_TYPE) ?? sortedDiskTypes[0])?.name}
      />
      <LookupField
        control={control}
        name="nodes.cloud.machineType"
        label="Machine Type"
        required
        lookup={machineTypes}
        options={sortBy(sortedMachineTypes, ({accelerators}) => (accelerators?.length ? 1 : 0)).map(
          ({name = '', vcpus, memory = 0, accelerators}) => ({
            value: name,
            label: sizeLabel(
              name,
              vcpus,
              Math.round(memory / 1024),
              ...(accelerators ?? []).map(
                ({guestAcceleratorCount, guestAcceleratorType}) => `${guestAcceleratorCount} ${guestAcceleratorType}`,
              ),
            ),
            group: accelerators?.length ? 'GPU / Accelerated' : 'CPU / General',
          }),
        )}
        fallback={cheapest?.name}
      />
      <CheckField control={control} name="nodes.cloud.preemptible" label="Preemptible" />
      <PairsField
        control={control}
        name="nodes.cloud.labels"
        label="Provider Labels"
        addLabel="Add Provider Label"
        validate={labelErrors}
      />
      <TagsField control={control} name="nodes.cloud.tags" label="Provider Tags" placeholder="Add tag..." />
    </>
  );
}

export const gcp = defineProvider<'gcp', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {serviceAccount: '', network: '', subnetwork: ''},
    Fields: ClusterFields,
    validate: ({network, subnetwork}, {dualStack}) =>
      dualStack
        ? {...(!network && {network: 'Required'}), ...((!network || !subnetwork) && {subnetwork: 'Required'})}
        : {},
    toSpec: ({serviceAccount, network, subnetwork}) => ({
      serviceAccount: isBase64(serviceAccount) ? serviceAccount : encodeBase64(serviceAccount),
      network,
      subnetwork: network && subnetwork,
    }),
    summary: ({network, subnetwork}) => [
      ['Network', network],
      ['Subnetwork', subnetwork],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      diskSize: spec?.diskSize ?? 25,
      diskType: spec?.diskType ?? '',
      zone: spec?.zone ?? '',
      machineType: spec?.machineType ?? '',
      preemptible: spec?.preemptible ?? false,
      labels: toPairs(spec?.labels),
      tags: spec?.tags ?? [],
    }),
    Fields: NodeFields,
    toSpec: ({labels, ...values}) => ({...values, labels: toLabels(labels)}),
    summary: spec => [
      ['Disk Size', spec.diskSize && `${spec.diskSize} GB`],
      ['Disk Type', spec.diskType],
      ['Machine Type', spec.machineType],
      ['Zone', spec.zone],
      ['Preemptible', spec.preemptible],
      ['Provider Tags', spec.tags],
      ['Provider Labels', toTexts(spec.labels)],
    ],
    useQuotaPayload: ({machineType, zone, diskSize}) => {
      const selected = useMachineTypes(zone).data?.find(({name}) => name === machineType);
      return selected && {diskSizeGB: diskSize, gcpSize: selected};
    },
  },
});
