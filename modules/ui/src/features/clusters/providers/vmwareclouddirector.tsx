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

import {Field, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useEffect, type ReactNode} from 'react';
import {useController, useFormContext, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  listProjectVMwareCloudDirectorCatalogs,
  listProjectVMwareCloudDirectorComputePolicies,
  listProjectVMwareCloudDirectorNetworks,
  listProjectVMwareCloudDirectorStorageProfiles,
  listProjectVMwareCloudDirectorTemplates,
  listVMwareCloudDirectorCatalogsNoCredentials,
  listVMwareCloudDirectorComputePoliciesNoCredentials,
  listVMwareCloudDirectorStorageProfilesNoCredentials,
  listVMwareCloudDirectorTemplatesNoCredentials,
  type VMwareCloudDirectorCloudSpec,
  type VMwareCloudDirectorComputePolicy,
  type VMwareCloudDirectorNodeSpec,
} from '@/api/generated';
import {NumberField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {useAdminSettings} from '@/data/settings';
import {required} from '@/lib/validation';
import type {OperatingSystem} from '../nodes/form';
import {sortBy, useCloud, useProviderOptions} from './cloud';
import {atLeast, FieldGroup, nameOptions, useImageOfSystem} from './form-parts';
import {useHiddenValue} from './hidden-value';
import {LookupField} from './lookup-field';
import {defineProvider} from './types';

const ALLOCATION_MODES = ['POOL', 'DHCP'];
/** The template depends on the catalog too, so the list below decides about the default. */
const NO_DEFAULTS = {};

interface Named {
  name?: string;
}

const clusterFields = z.object({
  credentials: z.enum(['user', 'token']),
  username: z.string(),
  password: z.string(),
  apiToken: z.string(),
  organization: z.string(),
  vdc: z.string(),
  ovdcNetworks: z.array(z.string()),
  storageProfile: z.string(),
  filesystem: z.string(),
  csiDisabled: z.boolean(),
});
type ClusterValues = z.infer<typeof clusterFields>;

const requireFields = (values: ClusterValues, context: z.RefinementCtx, names: (keyof ClusterValues)[]): void =>
  names
    .filter(name => !values[name] || (Array.isArray(values[name]) && values[name].length === 0))
    .forEach(name => context.addIssue({code: 'custom', path: [name], message: 'Required'}));

const presetSchema = clusterFields.superRefine((values, context) =>
  requireFields(values, context, values.csiDisabled ? [] : ['storageProfile', 'filesystem']),
);
const clusterSchema = presetSchema.superRefine((values, context) =>
  requireFields(values, context, [
    ...(values.credentials === 'user' ? (['username', 'password'] as const) : (['apiToken'] as const)),
    'organization',
    'vdc',
    'ovdcNetworks',
  ]),
);

const nodeSchema = z.object({
  cpus: atLeast(1),
  cpuCores: atLeast(1),
  memoryMB: atLeast(4),
  // The API accepts nothing smaller.
  diskSizeGB: atLeast(4),
  diskIOPS: z.number().int().min(0).nullable(),
  ipAllocationMode: z.string(),
  catalog: required,
  template: required,
  network: required,
  additionalNetworks: z.array(z.string()),
  placementPolicy: z.string(),
  sizingPolicy: z.string(),
  storageProfile: required,
  /** Existing machines keep these, there are no fields for them. */
  hidden: z.object({vapp: z.string().optional(), metadata: z.record(z.string(), z.string()).optional()}),
});
type NodeValues = z.infer<typeof nodeSchema>;

function useAccess() {
  const {spec} = useCloud<VMwareCloudDirectorCloudSpec>();
  return {
    credentials: {
      ...(spec.apiToken ? {APIToken: spec.apiToken} : {Username: spec.username, Password: spec.password}),
      Organization: spec.organization,
      VDC: spec.vdc,
    },
  };
}

const useStorageProfiles = () =>
  useProviderOptions<Named[]>('vmwareclouddirector-storage-profiles', {
    ...useAccess(),
    project: listProjectVMwareCloudDirectorStorageProfiles,
    cluster: listVMwareCloudDirectorStorageProfilesNoCredentials,
  });

/** The default of the datacenter, if it exists at the provider. */
const existing = (list: Named[] | undefined, name?: string): string =>
  (list?.some(item => item.name === name) && name) || '';

function ClusterFields(): ReactNode {
  const {control} = useFormContext<{cloud: ClusterValues}>();
  const {preset, datacenter, csiDisabled = false} = useCloud();
  const {field: credentials} = useController({control, name: 'cloud.credentials'});
  const access = useAccess();
  const networks = useProviderOptions<Named[]>('vmwareclouddirector-networks', {
    ...access,
    enabled: !preset,
    project: listProjectVMwareCloudDirectorNetworks,
  });
  const profiles = useStorageProfiles();
  // The schema needs to know it.
  useHiddenValue('cloud.csiDisabled', csiDisabled);

  const hint =
    preset || Object.values(access.credentials).every(Boolean) ? '' : 'Please enter your credentials first. ';
  const common = {control, required: !preset, disabled: !!preset};
  return (
    <>
      <Field label="Credentials">
        <ToggleGroup
          aria-label="Credentials"
          className="flex-wrap"
          value={[credentials.value]}
          disabled={!!preset}
          onValueChange={([type]) => type && credentials.onChange(type)}
        >
          <ToggleGroupItem value="user">User Credentials</ToggleGroupItem>
          <ToggleGroupItem value="token">API Token</ToggleGroupItem>
        </ToggleGroup>
      </Field>
      {credentials.value === 'user' ? (
        <>
          <TextField {...common} name="cloud.username" label="Username" />
          <TextField {...common} name="cloud.password" label="Password" secret />
        </>
      ) : (
        <TextField {...common} name="cloud.apiToken" label="API Token" secret />
      )}
      <TextField {...common} name="cloud.organization" label="Organization" />
      <TextField {...common} name="cloud.vdc" label="VDC" />
      <LookupField
        {...common}
        name="cloud.ovdcNetworks"
        label="Organization VDC Networks"
        description={
          preset
            ? 'The selected preset already contains a network.'
            : `${hint}Select one or more organization VDC networks to be used for the cluster.`
        }
        multiple
        lookup={networks}
        options={nameOptions(sortBy(networks.data, ({name}) => name))}
        fallback=""
      />
      {!csiDisabled && (
        <FieldGroup title="CSI Driver Settings">
          <LookupField
            control={control}
            name="cloud.storageProfile"
            label="Storage Profile"
            description={hint}
            required
            lookup={profiles}
            options={nameOptions(sortBy(profiles.data, ({name}) => name))}
            fallback={existing(profiles.data, datacenter.spec?.vmwareclouddirector?.storageProfile)}
          />
          <SelectField
            control={control}
            name="cloud.filesystem"
            label="Filesystem"
            required
            options={toOptions(['xfs', 'ext4'])}
          />
        </FieldGroup>
      )}
    </>
  );
}

/** The networks of the cluster. Machines can only be in these. */
function useNetworks(): string[] {
  const {spec, preset} = useCloud<VMwareCloudDirectorCloudSpec>();
  if (preset) {
    const settings = preset.providers?.find(({name}) => name === 'vmwareclouddirector')?.vmwareCloudDirector;
    return settings?.ovdcNetwork ? [settings.ovdcNetwork] : (settings?.ovdcNetworks ?? []);
  }
  return spec.ovdcNetworks?.length ? spec.ovdcNetworks : spec.ovdcNetwork ? [spec.ovdcNetwork] : [];
}

function NodeFields(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {os: OperatingSystem | ''; cloud: NodeValues}}>();
  const {datacenter} = useCloud();
  const [os, catalog, mode] = useWatch({
    control,
    name: ['nodes.os', 'nodes.cloud.catalog', 'nodes.cloud.ipAllocationMode'],
  });
  const defaults = datacenter.spec?.vmwareclouddirector;
  const access = useAccess();
  const catalogs = useProviderOptions<Named[]>('vmwareclouddirector-catalogs', {
    ...access,
    project: listProjectVMwareCloudDirectorCatalogs,
    cluster: listVMwareCloudDirectorCatalogsNoCredentials,
  });
  const templates = useProviderOptions<Named[]>(`vmwareclouddirector-templates-${catalog}`, {
    ...access,
    enabled: !!catalog,
    project: ({path, ...options}) =>
      listProjectVMwareCloudDirectorTemplates({path: {...path, catalog_name: catalog}, ...options}),
    cluster: ({path, ...options}) =>
      listVMwareCloudDirectorTemplatesNoCredentials({path: {...path, catalog_name: catalog}, ...options}),
  });
  const policies = useProviderOptions<VMwareCloudDirectorComputePolicy[]>('vmwareclouddirector-compute-policies', {
    ...access,
    project: listProjectVMwareCloudDirectorComputePolicies,
    cluster: listVMwareCloudDirectorComputePoliciesNoCredentials,
  });
  const profiles = useStorageProfiles();
  useImageOfSystem('nodes.cloud.template', NO_DEFAULTS);

  const allowed = useAdminSettings().providerConfiguration?.vmwareCloudDirector?.ipAllocationModes;
  const modes = allowed?.length ? allowed : ALLOCATION_MODES;
  const allowedMode = modes.includes(mode) ? mode : modes[0]!;
  useEffect(() => {
    if (allowedMode !== mode) {
      setValue('nodes.cloud.ipAllocationMode', allowedMode, {shouldDirty: true});
    }
  }, [allowedMode, mode, setValue]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField control={control} name="nodes.cloud.cpus" label="CPUs" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.cpuCores" label="Cores per CPU" min={1} integer required />
        <NumberField control={control} name="nodes.cloud.memoryMB" label="Memory (MB)" min={4} integer required />
        <NumberField control={control} name="nodes.cloud.diskSizeGB" label="Disk Size (GB)" min={4} integer required />
      </div>
      <NumberField
        control={control}
        name="nodes.cloud.diskIOPS"
        label="Disk IOPS"
        description="Leave empty or 0 to use default value for the selected template."
        min={0}
        integer
      />
      <SelectField
        control={control}
        name="nodes.cloud.ipAllocationMode"
        label="IP Allocation Mode"
        options={toOptions(modes)}
      />
      <LookupField
        control={control}
        name="nodes.cloud.catalog"
        label="Catalog"
        required
        lookup={catalogs}
        options={nameOptions(catalogs.data)}
        fallback={existing(catalogs.data, defaults?.catalog)}
        onSelect={() => setValue('nodes.cloud.template', '', {shouldDirty: true})}
      />
      <LookupField
        control={control}
        name="nodes.cloud.template"
        label="Template"
        required
        disabled={!catalog}
        lookup={templates}
        options={nameOptions(templates.data)}
        fallback={existing(templates.data, defaults?.templates?.[os])}
      />
      <FieldGroup title="VM Placement Settings">
        <NetworkFields />
        <LookupField
          control={control}
          name="nodes.cloud.placementPolicy"
          label="Placement Policy"
          lookup={policies}
          options={nameOptions(policies.data?.filter(({isSizingOnly}) => !isSizingOnly))}
          fallback=""
        />
        <LookupField
          control={control}
          name="nodes.cloud.sizingPolicy"
          label="Sizing Policy"
          lookup={policies}
          options={nameOptions(policies.data?.filter(({isSizingOnly}) => isSizingOnly))}
          fallback=""
        />
        <LookupField
          control={control}
          name="nodes.cloud.storageProfile"
          label="Storage Profile"
          required
          lookup={profiles}
          options={nameOptions(profiles.data)}
          fallback={existing(profiles.data, defaults?.storageProfile)}
        />
      </FieldGroup>
    </>
  );
}

const LOADED = {isFetching: false, error: null, data: true};

function NetworkFields(): ReactNode {
  const {control, setValue} = useFormContext<{nodes: {cloud: NodeValues}}>();
  const networks = useNetworks();
  const [network, additional] = useWatch({
    control,
    name: ['nodes.cloud.network', 'nodes.cloud.additionalNetworks'],
  });
  const others = networks.filter(name => name !== network);
  const first = networks[0];
  const isGone = !!first && !networks.includes(network);
  useEffect(() => {
    if (isGone) {
      setValue('nodes.cloud.network', first, {shouldDirty: true, shouldValidate: true});
    }
  }, [isGone, first, setValue]);

  return (
    <>
      <SelectField
        control={control}
        name="nodes.cloud.network"
        label="Network"
        required
        disabled={networks.length === 1}
        options={toOptions(first ? networks : [network].filter(Boolean))}
      />
      {(others.length > 0 || additional.length > 0) && (
        <LookupField
          control={control}
          name="nodes.cloud.additionalNetworks"
          label="Additional Networks"
          multiple
          lookup={LOADED}
          options={toOptions(first ? others : additional)}
          fallback=""
        />
      )}
    </>
  );
}

const toNodeSpec = ({hidden, diskIOPS, ...values}: NodeValues): VMwareCloudDirectorNodeSpec => ({
  ...Object.fromEntries(Object.entries({...hidden, ...values}).filter(([, value]) => value !== '')),
  ...(diskIOPS !== null && {diskIOPS}),
});

export const vmwareclouddirector = defineProvider<'vmwareclouddirector', ClusterValues, NodeValues>({
  cluster: {
    schema: clusterSchema,
    presetSchema,
    defaults: {
      credentials: 'user',
      username: '',
      password: '',
      apiToken: '',
      organization: '',
      vdc: '',
      ovdcNetworks: [],
      storageProfile: '',
      filesystem: 'ext4',
      csiDisabled: false,
    },
    Fields: ClusterFields,
    toSpec: ({credentials, username, password, apiToken, storageProfile, filesystem, csiDisabled, ...values}) => ({
      ...values,
      ...(credentials === 'user' ? {username, password} : {apiToken}),
      ...(!csiDisabled && {csi: {storageProfile, filesystem}}),
    }),
    summary: ({username, organization, vdc, ovdcNetworks, vapp, csi}) => [
      ['Username', username],
      ['Organization', organization],
      ['VDC', vdc],
      ['Organization VDC Networks', ovdcNetworks],
      ['VApp', vapp],
      ['Storage Profile', csi?.storageProfile],
      ['Filesystem', csi?.filesystem],
    ],
  },
  nodes: {
    schema: nodeSchema,
    defaults: spec => ({
      cpus: spec?.cpus ?? 2,
      cpuCores: spec?.cpuCores ?? 1,
      memoryMB: spec?.memoryMB ?? 2048,
      // Existing machines may have none. A default would replace them, so the user has to enter a size.
      diskSizeGB: (spec ? spec.diskSizeGB : 20) as number,
      diskIOPS: spec ? (spec.diskIOPS ?? null) : 0,
      ipAllocationMode: spec?.ipAllocationMode ?? 'DHCP',
      catalog: spec?.catalog ?? '',
      template: spec?.template ?? '',
      network: spec?.network ?? '',
      additionalNetworks: spec?.additionalNetworks ?? [],
      placementPolicy: spec?.placementPolicy ?? '',
      sizingPolicy: spec?.sizingPolicy ?? '',
      storageProfile: spec?.storageProfile ?? '',
      hidden: {vapp: spec?.vapp, metadata: spec?.metadata},
    }),
    Fields: NodeFields,
    toSpec: toNodeSpec,
    summary: spec => [
      ['CPUs', spec.cpus],
      ['Cores per CPU', spec.cpuCores],
      ['Memory', spec.memoryMB && `${spec.memoryMB} MB`],
      ['Disk Size', spec.diskSizeGB && `${spec.diskSizeGB} GB`],
      ['Disk IOPS', spec.diskIOPS || undefined],
      ['Storage Profile', spec.storageProfile],
      ['Placement Policy', spec.placementPolicy],
      ['Sizing Policy', spec.sizingPolicy],
      ['IP Allocation Mode', spec.ipAllocationMode],
      ['Network', spec.network],
      ['Additional Networks', spec.additionalNetworks],
      ['VApp', spec.vapp],
      ['Catalog', spec.catalog],
      ['Template', spec.template],
    ],
    useQuotaPayload: values => ({vmDirectorNodeSpec: toNodeSpec(values)}),
  },
});
