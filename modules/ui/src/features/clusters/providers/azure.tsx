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
import {useEffect, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listAzureAvailabilityZonesNoCredentialsV2,
  listAzureSizesNoCredentialsV2,
  listProjectAzureAvailabilityZones,
  listProjectAzureResourceGroups,
  listProjectAzureRouteTables,
  listProjectAzureSecurityGroups,
  listProjectAzureSizes,
  listProjectAzureSubnets,
  listProjectAzureVnets,
  type AzureAvailabilityZonesList,
  type AzureCloudSpec,
  type AzureResourceGroupsList,
  type AzureRouteTablesList,
  type AzureSecurityGroupsList,
  type AzureSize,
  type AzureSubnetsList,
  type AzureVirtualNetworksList,
} from '@/api/generated';
import {CheckField, NumberField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {tagErrors, toLabels, toPairs, toTexts} from '@/lib/labels';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {LookupField, PairsField, SuggestField, sizeLabel} from './lookup-field';
import {defineProvider} from './types';

const MIN_OS_DISK_SIZE = 30;
const RHEL_OS_DISK_SIZE = 64;

const clusterSchema = z.object({
  clientID: required,
  clientSecret: required,
  tenantID: required,
  subscriptionID: required,
  loadBalancerSKU: z.string(),
  resourceGroup: z.string(),
  vnetResourceGroup: z.string(),
  routeTable: z.string(),
  securityGroup: z.string(),
  vnet: z.string(),
  subnet: z.string(),
  assignAvailabilitySet: z.boolean(),
});
const nodeSchema = z.object({
  size: required,
  zone: z.string(),
  imageID: z.string(),
  osDiskSize: integer(MIN_OS_DISK_SIZE),
  dataDiskSize: integer(0).nullable(),
  tags: z.custom<KeyValuePair[]>(pairs => !tagErrors(pairs as KeyValuePair[])),
  assignPublicIP: z.boolean(),
  enableAcceleratedNetworking: z.boolean(),
});

type ClusterValues = z.infer<typeof clusterSchema>;
type NodeValues = z.infer<typeof nodeSchema>;

function useCredentials() {
  const {clientID, clientSecret, tenantID, subscriptionID} = useCloud<AzureCloudSpec>().spec;
  return {ClientID: clientID, ClientSecret: clientSecret, TenantID: tenantID, SubscriptionID: subscriptionID};
}

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {datacenter, preset, spec} = useCloud<AzureCloudSpec>();
  const credentials = useCredentials();
  const complete = Object.values(credentials).every(Boolean);
  const group = spec.vnetResourceGroup || spec.resourceGroup;
  const Location = datacenter.spec?.azure?.location;
  const inGroup = {credentials, headers: {Location, ResourceGroup: group}, enabled: !preset && !!group};

  const groups = useProviderOptions<AzureResourceGroupsList>('azure resource groups', {
    credentials,
    headers: {Location},
    enabled: !preset,
    project: listProjectAzureResourceGroups,
  });
  const routeTables = useProviderOptions<AzureRouteTablesList>('azure route tables', {
    ...inGroup,
    project: listProjectAzureRouteTables,
  });
  const securityGroups = useProviderOptions<AzureSecurityGroupsList>('azure security groups', {
    ...inGroup,
    project: listProjectAzureSecurityGroups,
  });
  const vnets = useProviderOptions<AzureVirtualNetworksList>('azure vnets', {
    ...inGroup,
    project: listProjectAzureVnets,
  });
  const subnets = useProviderOptions<AzureSubnetsList>('azure subnets', {
    credentials,
    headers: {ResourceGroup: group, VirtualNetwork: spec.vnet},
    enabled: inGroup.enabled && !!spec.vnet,
    project: listProjectAzureSubnets,
  });

  const field = {control, disabled: !!preset};
  const needed = {...field, secret: true, required: !preset};
  const sorted = (names?: string[]) => sortBy(names, name => name);
  const groupField = {
    ...field,
    lookup: groups,
    options: sorted(groups.data?.resourceGroups),
    description: preset || complete ? undefined : 'Enter your credentials to load autocompletions.',
  };
  // KKP creates these parts itself in a new resource group.
  const partField = {
    ...field,
    disabled: !!preset || !group,
    description:
      preset || (complete && group) ? undefined : 'Enter your credentials and resource group to load autocompletions.',
  };
  return (
    <>
      <TextField {...needed} name="cloud.clientID" label="Client ID" />
      <TextField {...needed} name="cloud.clientSecret" label="Client Secret" />
      <TextField {...needed} name="cloud.tenantID" label="Tenant ID" />
      <TextField {...needed} name="cloud.subscriptionID" label="Subscription ID" />
      <SelectField
        {...field}
        name="cloud.loadBalancerSKU"
        label="LoadBalancer SKU"
        clearable
        options={toOptions(['standard'])}
        description='If not specified default SKU "standard" will be used.'
      />
      <SuggestField {...groupField} name="cloud.resourceGroup" label="Resource Group" />
      <SuggestField {...groupField} name="cloud.vnetResourceGroup" label="VNet Resource Group" />
      <SuggestField
        {...partField}
        name="cloud.routeTable"
        label="Route Table"
        lookup={routeTables}
        options={sorted(routeTables.data?.routeTables)}
      />
      <SuggestField
        {...partField}
        name="cloud.securityGroup"
        label="Security Group"
        lookup={securityGroups}
        options={sorted(securityGroups.data?.securityGroups)}
      />
      <SuggestField
        {...partField}
        name="cloud.vnet"
        label="VNet"
        lookup={vnets}
        options={sorted(vnets.data?.virtualNetworks)}
      />
      <SuggestField
        {...partField}
        name="cloud.subnet"
        label="Subnet"
        disabled={partField.disabled || !spec.vnet}
        lookup={subnets}
        options={sorted(subnets.data?.subnets)}
        description={
          preset || (complete && group && spec.vnet)
            ? undefined
            : 'Enter your credentials, resource group and VNet to load autocompletions.'
        }
      />
      <CheckField
        control={control}
        name="cloud.assignAvailabilitySet"
        label="Assign Availability Set"
        description="Enable to create availability set and assign worker machines to it."
      />
    </>
  );
}

function useSizes() {
  const {datacenter} = useCloud();
  return useProviderOptions<AzureSize[]>('azure sizes', {
    project: listProjectAzureSizes,
    cluster: listAzureSizesNoCredentialsV2,
    credentials: useCredentials(),
    headers: {Location: datacenter.spec?.azure?.location, DatacenterName: datacenter.metadata?.name},
  });
}

function NodeFields(): ReactNode {
  const {control, getValues, setValue} = useFormContext<{nodes: {cloud: NodeValues; os?: string}}>();
  const {datacenter, spec} = useCloud<AzureCloudSpec>();
  const [size, accelerated, os] = useWatch({
    control,
    name: ['nodes.cloud.size', 'nodes.cloud.enableAcceleratedNetworking', 'nodes.os'],
  });
  const hasZones = !spec.assignAvailabilitySet;

  const sizes = useSizes();
  const usable = (sizes.data ?? []).filter(option => !accelerated || option.acceleratedNetworkingEnabled);
  const cheapest = sortBy(
    sortBy(usable, ({memoryInMB}) => memoryInMB),
    ({numberOfCores}) => numberOfCores,
  )[0]?.name;
  const zones = useProviderOptions<AzureAvailabilityZonesList>('azure zones', {
    project: listProjectAzureAvailabilityZones,
    cluster: listAzureAvailabilityZonesNoCredentialsV2,
    credentials: useCredentials(),
    headers: {Location: datacenter.spec?.azure?.location, SKUName: size},
    clusterHeaders: {SKUName: size},
    enabled: hasZones && !!size,
  });

  // Also applies to the size of existing machines, which is kept otherwise.
  const unsupported =
    accelerated &&
    sizes.data?.some(({name, acceleratedNetworkingEnabled}) => name === size && !acceleratedNetworkingEnabled);
  useEffect(() => {
    if (unsupported) {
      setValue('nodes.cloud.size', cheapest ?? '', {shouldDirty: true});
    }
  }, [unsupported, cheapest, setValue]);

  // Images of RHEL need more space.
  useEffect(() => {
    if (os === 'rhel' && getValues('nodes.cloud.osDiskSize') < RHEL_OS_DISK_SIZE) {
      setValue('nodes.cloud.osDiskSize', RHEL_OS_DISK_SIZE);
    }
  }, [os, getValues, setValue]);

  return (
    <>
      <LookupField
        control={control}
        name="nodes.cloud.size"
        label="Node Size"
        required
        lookup={sizes}
        options={sortBy(usable, ({numberOfGPUs}) => (numberOfGPUs ? 1 : 0)).map(
          ({name = '', numberOfCores, memoryInMB = 0, numberOfGPUs}) => ({
            value: name,
            label: sizeLabel(
              name,
              numberOfCores,
              Math.round(memoryInMB / 1024),
              numberOfGPUs ? `${numberOfGPUs} GPU` : undefined,
            ),
            group: numberOfGPUs ? 'GPU Supported' : 'Standard',
          }),
        )}
        fallback={cheapest}
      />
      <LookupField
        control={control}
        name="nodes.cloud.zone"
        label="Zone"
        disabled={!hasZones}
        lookup={zones}
        options={toOptions(sortBy(zones.data?.zones, zone => zone))}
        fallback=""
        description={
          !hasZones
            ? 'Assigning availability zones is disabled in this cluster.'
            : size
              ? undefined
              : 'Please select node size first.'
        }
      />
      <TextField
        control={control}
        name="nodes.cloud.imageID"
        label="Image ID"
        description="Please note that snapshots are not supported."
      />
      <NumberField
        control={control}
        name="nodes.cloud.osDiskSize"
        label="OS Disk Size in GB"
        required
        integer
        min={MIN_OS_DISK_SIZE}
      />
      <NumberField control={control} name="nodes.cloud.dataDiskSize" label="Data Disk Size in GB" integer min={0} />
      <CheckField control={control} name="nodes.cloud.assignPublicIP" id="assignPublicIP" label="Assign Public IP" />
      <CheckField control={control} name="nodes.cloud.enableAcceleratedNetworking" label="Accelerated Networking" />
      <PairsField
        control={control}
        name="nodes.cloud.tags"
        label="Provider Tags"
        addLabel="Add Provider Tag"
        validate={tagErrors}
      />
    </>
  );
}

const diskSize = (size?: number): string => (size ? `${size} GB` : 'Default');

export const azure = defineProvider<'azure', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    defaults: {
      clientID: '',
      clientSecret: '',
      tenantID: '',
      subscriptionID: '',
      loadBalancerSKU: '',
      resourceGroup: '',
      vnetResourceGroup: '',
      routeTable: '',
      securityGroup: '',
      vnet: '',
      subnet: '',
      assignAvailabilitySet: true,
    },
    Fields: ClusterFields,
    // The fields for parts of a resource group are disabled without one, and may still contain a text.
    toSpec: values => {
      const inGroup = (value: string) => (values.vnetResourceGroup || values.resourceGroup ? value : '');
      return {
        ...values,
        routeTable: inGroup(values.routeTable),
        securityGroup: inGroup(values.securityGroup),
        vnet: inGroup(values.vnet),
        subnet: values.vnet && inGroup(values.subnet),
      };
    },
    summary: spec => [
      ['LoadBalancer SKU', spec.loadBalancerSKU],
      ['Resource Group', spec.resourceGroup],
      ['VNet Resource Group', spec.vnetResourceGroup],
      ['Route Table', spec.routeTable],
      ['Security Group', spec.securityGroup],
      ['Subnet', spec.subnet],
      ['VNet', spec.vnet],
      ['Assign Availability Set', spec.assignAvailabilitySet],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      size: spec?.size ?? '',
      zone: spec?.zones?.[0] ?? '',
      imageID: spec?.imageID ?? '',
      osDiskSize: spec?.osDiskSize || MIN_OS_DISK_SIZE,
      dataDiskSize: spec?.dataDiskSize ?? 0,
      tags: toPairs(spec?.tags),
      assignPublicIP: spec?.assignPublicIP ?? false,
      enableAcceleratedNetworking: spec?.enableAcceleratedNetworking ?? false,
    }),
    Fields: NodeFields,
    toSpec: ({zone, tags, dataDiskSize, ...values}, cloud) => ({
      ...values,
      dataDiskSize: dataDiskSize ?? 0,
      zones: zone && !(cloud as AzureCloudSpec).assignAvailabilitySet ? [zone] : [],
      tags: toLabels(tags),
    }),
    summary: spec => [
      ['Node Size', spec.size],
      ['Zones', spec.zones],
      ['Image ID', spec.imageID],
      ['Data Disk Size', diskSize(spec.dataDiskSize)],
      ['OS Disk Size', diskSize(spec.osDiskSize)],
      ['Assign Public IP', spec.assignPublicIP],
      ['Accelerated Networking', spec.enableAcceleratedNetworking],
      ['Provider Tags', toTexts(spec.tags)],
    ],
    useQuotaPayload: ({size, osDiskSize, dataDiskSize}) => {
      const selected = useSizes().data?.find(({name}) => name === size);
      return (
        selected && {
          diskSizeGB: osDiskSize,
          azureSize: {
            ...selected,
            osDiskSizeInMB: osDiskSize * 1024,
            resourceDiskSizeInMB: (dataDiskSize ?? 0) * 1024,
          },
        }
      );
    },
  },
});
