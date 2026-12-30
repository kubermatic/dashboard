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

import {Button, RadioGroup, RadioGroupItem} from '@kubermatic/ui-kit';
import {Shuffle} from '@kubermatic/ui-kit/icons';
import type {UseQueryResult} from '@tanstack/react-query';
import {useEffect, type ReactNode} from 'react';
import {useController, useFormContext, useWatch} from 'react-hook-form';
import {
  listProjectAksLocations,
  listProjectAksResourceGroups,
  listProjectAksVersions,
  listProjectAksvmSizes,
  listProjectEksClusterRoles,
  listProjectEksSecurityGroups,
  listProjectEksSubnets,
  listProjectEksVersions,
  listProjectEksvpcs,
  listProjectGkeDiskTypes,
  listProjectGkeVersions,
  listProjectGkevmSizes,
  listProjectGkeZones,
  type AksLocation,
  type AksvmSize,
  type AzureResourceGroup,
  type EksClusterRole,
  type EksSecurityGroup,
  type EksSubnet,
  type Eksvpc,
  type GcpMachineSize,
  type GkeDiskType,
  type GkeZone,
  type MasterVersion,
} from '@/api/generated';
import {CheckField, NumberField, SelectField, TextField, toOptions, type Option} from '@/components/form-fields';
import {randomName} from '@/lib/random-name';
import {LookupField, sizeLabel, SuggestField} from '../providers/lookup-field';
import {useProviderLookup, type Headers} from './credentials';
import {DEFAULT_POOL, MAX_NODES, type ClusterValues, type Pool} from './requests';

export const DEFAULTS = {
  aksLocation: 'eastus',
  aksSize: 'Standard_DS2_v2',
  gkeZone: 'us-central1-c',
  gkeMachine: 'e2-medium',
  gkeDisk: 'pd-standard',
};

/** The default, if the provider offers it. */
export const offered = (name: string, options: Option[]): string =>
  options.some(({value}) => value === name) ? name : '';

const names = (versions?: MasterVersion[]): string[] => (versions ?? []).map(({version = ''}) => version);

const nameOptions = (list?: {name?: string}[] | null): Option[] => toOptions((list ?? []).map(({name = ''}) => name));

export const aksSizeOptions = (sizes?: AksvmSize[] | null): Option[] =>
  (sizes ?? []).map(({name = '', numberOfCores, memoryInMB = 0}) => ({
    value: name,
    label: sizeLabel(name, numberOfCores, memoryInMB / 1024),
  }));

export const gkeSizeOptions = (sizes?: GcpMachineSize[] | null): Option[] =>
  (sizes ?? []).map(({name = '', vcpus, memory = 0}) => ({
    value: name,
    label: sizeLabel(name, vcpus, Math.round((memory / 1024) * 10) / 10),
  }));

export const gkeDiskOptions = (types?: GkeDiskType[] | null): Option[] =>
  (types ?? []).map(({name = '', description}) => ({
    value: name,
    label: description ? `${name} (${description})` : name,
  }));

interface DetailsProps {
  /** The credentials. */
  headers: Headers;
}

/** The name of a cluster, or of its machines. */
export function NameField({of}: {of: 'cluster' | 'machine deployment'}): ReactNode {
  const {control, setValue} = useFormContext<{name: string}>();
  return (
    <div className="flex items-start gap-2">
      <div className="flex-1">
        <TextField
          control={control}
          name="name"
          label="Name"
          description={`Enter a unique name for this ${of}`}
          required
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="mt-5"
        aria-label="Generate name"
        onClick={() => setValue('name', randomName(), {shouldDirty: true, shouldValidate: true})}
      >
        <Shuffle />
      </Button>
    </div>
  );
}

export function AksDetails({headers}: DetailsProps): ReactNode {
  const {control} = useFormContext<ClusterValues>();
  const location = useWatch({control, name: 'aks.location'});
  // The versions do not depend on the credentials.
  const versions = useProviderLookup<MasterVersion[]>('aks-versions', listProjectAksVersions, {});
  const locations = useProviderLookup<AksLocation[]>('aks-locations', listProjectAksLocations, headers);
  const groups = useProviderLookup<AzureResourceGroup[]>('aks-groups', listProjectAksResourceGroups, headers);
  const sizes = useProviderLookup<AksvmSize[]>(
    'aks-sizes',
    listProjectAksvmSizes,
    location ? {...headers, Location: location} : undefined,
  );
  const places = nameOptions(locations.data);
  return (
    <>
      <NameField of="cluster" />
      <SuggestField
        control={control}
        name="aks.version"
        label="Kubernetes Version"
        lookup={versions}
        options={names(versions.data)}
        required
      />
      <LookupField
        control={control}
        name="aks.location"
        label="Location"
        lookup={locations}
        options={places}
        fallback={offered(DEFAULTS.aksLocation, places)}
        required
      />
      <LookupField
        control={control}
        name="aks.resourceGroup"
        label="Resource Group"
        lookup={groups}
        options={nameOptions(groups.data)}
        required
      />
      <h3 className="font-medium">Node Pool</h3>
      <AksPoolFields prefix="aks.pool." sizes={sizes} />
    </>
  );
}

interface AksPoolFieldsProps {
  /** Where the pool is in the form: empty, or a path that ends with a dot. */
  prefix: '' | 'aks.pool.';
  sizes: Pick<UseQueryResult<AksvmSize[]>, 'data' | 'error' | 'isFetching'>;
  /** The first pool of a cluster has to be for the system. */
  chooseMode?: boolean;
}

/** Fields of a node pool, for the wizard and the dialog. */
export function AksPoolFields({prefix, sizes, chooseMode}: AksPoolFieldsProps): ReactNode {
  const {control} = useFormContext();
  const options = aksSizeOptions(sizes.data);
  return (
    <>
      <TextField
        control={control}
        name={`${prefix}name`}
        label="Node Pool Name"
        description="Enter node pool name. It must contain only lowercase letters and numbers."
        required
      />
      <LookupField
        control={control}
        name={`${prefix}vmSize`}
        label="VM Size"
        lookup={sizes}
        options={options}
        fallback={offered(DEFAULTS.aksSize, options)}
        required
      />
      {chooseMode && (
        <SelectField
          control={control}
          name={`${prefix}mode`}
          label="Mode"
          description="System node pools run the system pods of the cluster, user node pools run the applications."
          options={toOptions(['System', 'User'])}
          required
        />
      )}
      <ScalingFields prefix={prefix} countLabel="Count" />
    </>
  );
}

/** The number of nodes, with or without the autoscaler. */
export function ScalingFields({prefix, countLabel}: {prefix: string; countLabel: string}): ReactNode {
  const {control} = useFormContext();
  const autoscaling = useWatch({control, name: `${prefix}autoscaling` satisfies `${string}${keyof Pool}`}) as boolean;
  return (
    <>
      <NumberField
        control={control}
        name={`${prefix}count`}
        label={countLabel}
        min={1}
        max={MAX_NODES}
        integer
        required
      />
      <CheckField
        control={control}
        name={`${prefix}autoscaling`}
        label="Enable AutoScaling"
        description="This option is recommended so that cluster sized correctly for the current running workloads."
      />
      {autoscaling && (
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            control={control}
            name={`${prefix}maxCount`}
            label="Max Count"
            description="The maximum number of nodes for auto-scaling. Maximum value can be 1000."
            min={1}
            max={MAX_NODES}
            integer
            required
          />
          <NumberField
            control={control}
            name={`${prefix}minCount`}
            label="Min Count"
            description="The minimum number of nodes for auto-scaling. Minimum value can be 1"
            min={1}
            max={MAX_NODES}
            integer
            required
          />
        </div>
      )}
    </>
  );
}

export function EksDetails({headers}: DetailsProps): ReactNode {
  const {control, getValues, setValue} = useFormContext<ClusterValues>();
  const vpcId = useWatch({control, name: 'eks.vpcId'});
  const inVpc = vpcId ? {...headers, VpcId: vpcId} : undefined;
  const versions = useProviderLookup<MasterVersion[]>('eks-versions', listProjectEksVersions, {});
  const roles = useProviderLookup<EksClusterRole[]>('eks-roles', listProjectEksClusterRoles, headers);
  const vpcs = useProviderLookup<Eksvpc[]>('eks-vpcs', listProjectEksvpcs, headers);
  const subnets = useProviderLookup<EksSubnet[]>('eks-subnets', listProjectEksSubnets, inVpc);
  const groups = useProviderLookup<EksSecurityGroup[]>('eks-security-groups', listProjectEksSecurityGroups, inVpc);

  // Starts with the default subnets of the VPC. Coming back to this step keeps what was selected.
  const inThisVpc = subnets.data;
  useEffect(() => {
    if (inThisVpc && !inThisVpc.some(({subnetId = ''}) => getValues('eks.subnetIds').includes(subnetId))) {
      const defaults = inThisVpc.filter(subnet => subnet.default).map(({subnetId = ''}) => subnetId);
      setValue('eks.subnetIds', defaults);
    }
  }, [inThisVpc, getValues, setValue]);

  return (
    <>
      <NameField of="cluster" />
      <SuggestField
        control={control}
        name="eks.version"
        label="Kubernetes Version"
        lookup={versions}
        options={names(versions.data)}
        required
      />
      <LookupField
        control={control}
        name="eks.roleArn"
        label="Cluster Service Role"
        lookup={roles}
        options={(roles.data ?? []).map(({arn = '', roleName = ''}) => ({value: arn, label: roleName}))}
        required
      />
      <LookupField
        control={control}
        name="eks.vpcId"
        label="VPC"
        description="Select a VPC to use for your EKS cluster resources."
        lookup={vpcs}
        options={(vpcs.data ?? []).map(vpc => ({
          value: vpc.id ?? '',
          label: vpc.default ? `${vpc.id} (default)` : (vpc.id ?? ''),
        }))}
        fallback={vpcs.data?.find(vpc => vpc.default)?.id ?? ''}
        required
      />
      <LookupField
        control={control}
        name="eks.subnetIds"
        label="Subnets"
        description="Select the subnets in your VPC where the control plane may place elastic network interfaces (ENIs) to facilitate communication with your cluster. Subnets specified must be in at least two different AZs"
        lookup={subnets}
        options={subnetOptions(subnets.data)}
        fallback=""
        disabled={!vpcId}
        multiple
        required
      />
      <LookupField
        control={control}
        name="eks.securityGroupIds"
        label="Security Groups"
        description="Choose the security groups to apply to the EKS-managed Elastic Network Interfaces that are created in your worker node subnets"
        lookup={groups}
        options={toOptions((groups.data ?? []).map(({groupId = ''}) => groupId))}
        fallback=""
        disabled={!vpcId}
        multiple
        required
      />
    </>
  );
}

export const subnetOptions = (subnets?: EksSubnet[] | null): Option[] =>
  (subnets ?? []).map(({subnetId = '', availabilityZone}) => ({
    value: subnetId,
    label: availabilityZone ? `${subnetId} (${availabilityZone})` : subnetId,
  }));

const VERSION_MODES = [
  {
    value: 'Manual',
    label: 'Static Version',
    description:
      "Manually manage the version upgrades, GKE will only upgrade the control plane and nodes if it's necessary to maintain security and compatibility.",
  },
  {
    value: 'Auto',
    label: 'Release Channel',
    description: "Let GKE automatically manage the cluster's control plane version.",
  },
];

export function GkeDetails({headers}: DetailsProps): ReactNode {
  const {control} = useFormContext<ClusterValues>();
  const [zone, mode, channel] = useWatch({control, name: ['gke.zone', 'gke.mode', 'gke.releaseChannel']});
  const inZone = zone ? {...headers, Zone: zone} : undefined;
  const zones = useProviderLookup<GkeZone[]>('gke-zones', listProjectGkeZones, headers);
  const versions = useProviderLookup<MasterVersion[]>(
    'gke-versions',
    listProjectGkeVersions,
    inZone && {...inZone, Mode: mode, ...(mode === 'Auto' && {ReleaseChannel: channel.toUpperCase()})},
  );
  const machines = useProviderLookup<GcpMachineSize[]>('gke-sizes', listProjectGkevmSizes, inZone);
  const disks = useProviderLookup<GkeDiskType[]>('gke-disks', listProjectGkeDiskTypes, inZone);
  const {field: modeField} = useController({control, name: 'gke.mode'});

  const zoneOptions = nameOptions(zones.data);
  const machineOptions = gkeSizeOptions(machines.data);
  const diskOptions = gkeDiskOptions(disks.data);
  return (
    <>
      <NameField of="cluster" />
      <LookupField
        control={control}
        name="gke.zone"
        label="Zone"
        description="Select zone in which your cluster is located."
        lookup={zones}
        options={zoneOptions}
        fallback={offered(DEFAULTS.gkeZone, zoneOptions)}
        required
      />
      <h3 className="font-medium">Kubernetes Version</h3>
      <p className="text-sm text-muted-foreground">This version will also be used for initial nodepool</p>
      <RadioGroup aria-label="Kubernetes Version" value={modeField.value} onValueChange={modeField.onChange}>
        {VERSION_MODES.map(({value, label, description}) => (
          <RadioGroupItem key={value} value={value}>
            <span className="flex flex-col">
              <span className="font-medium">{label}</span>
              <span className="text-sm text-muted-foreground">{description}</span>
            </span>
          </RadioGroupItem>
        ))}
      </RadioGroup>
      {mode === 'Auto' && (
        <SelectField
          control={control}
          name="gke.releaseChannel"
          label="Release Channel"
          options={toOptions(['Rapid', 'Regular', 'Stable'])}
          required
        />
      )}
      <LookupField
        control={control}
        name="gke.version"
        label="Version"
        description="Select the cluster's control plane version."
        lookup={versions}
        options={toOptions(names(versions.data))}
        fallback={versions.data?.find(version => version.default)?.version ?? ''}
        required
      />
      <h3 className="font-medium">Initial Node Pool</h3>
      <p className="text-sm text-muted-foreground">
        Its name is <b>{DEFAULT_POOL}</b> and can&apos;t be changed.
      </p>
      <LookupField
        control={control}
        name="gke.machineType"
        label="Machine Type"
        description="Select vCPU cores and memory"
        lookup={machines}
        options={machineOptions}
        fallback={offered(DEFAULTS.gkeMachine, machineOptions)}
      />
      <LookupField
        control={control}
        name="gke.diskType"
        label="Disk Type"
        description="SSD persistent disk is better for random IOPS or for streaming throughput with low latency."
        lookup={disks}
        options={diskOptions}
        fallback={offered(DEFAULTS.gkeDisk, diskOptions)}
      />
      <NumberField
        control={control}
        name="gke.diskSizeGb"
        label="Disk Size (GB)"
        description="Boot disk size is permanent."
        min={10}
        max={65536}
        integer
        required
      />
      <NumberField
        control={control}
        name="gke.nodeCount"
        label="Initial Node Count"
        description="Set Number of nodes"
        min={1}
        max={MAX_NODES}
        integer
        required
      />
    </>
  );
}
