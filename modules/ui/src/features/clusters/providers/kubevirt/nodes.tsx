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

import {ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useEffect, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import type {KubevirtCloudSpec, KubevirtNodeSpec, KubevirtNodeSize} from '@/api/generated';
import {NumberField} from '@/components/form-fields';
import {sortBy, useCloud} from '../cloud';
import {FieldGroup, nameOptions, useImageOfSystem} from '../form-parts';
import {useHiddenValue} from '../hidden-value';
import {LookupField} from '../lookup-field';
import type {ProviderForm, QuotaPayload, SummaryLine} from '../types';
import {InstancetypeFields} from './instancetype-fields';
import {parseQuantity, toInstancetypes} from './instancetypes';
import {useInstancetypes, useOsImages, usePreferences, useStorageClasses, useSubnets} from './lookups';
import {SchedulingFields} from './scheduling-fields';
import {defaults, minDisk, minMemory, schema, toSpec, type Values} from './values';

interface Form {
  nodes: {os?: string; cloud: Values};
}

const NO_IMAGES = {};

/** Fills in the defaults of the datacenter. A field that the user has cleared is null, and stays empty. */
function useNodeDefaults(): void {
  const {control, setValue} = useFormContext<Form>();
  const {datacenter} = useCloud();
  const nodeDefaults = datacenter.spec?.kubevirt?.nodeDefaults;
  const cpus = nodeDefaults?.cpus || '2';
  const memory = nodeDefaults?.memory || '4000';
  const primaryDiskSize = nodeDefaults?.primaryDiskSize || '25';
  const [cpusValue, memoryValue, diskValue] = useWatch({
    control,
    name: ['nodes.cloud.cpus', 'nodes.cloud.memory', 'nodes.cloud.diskSize'],
  });
  useEffect(() => {
    if (cpusValue === undefined) {
      setValue('nodes.cloud.cpus', Number(cpus));
    }
    if (memoryValue === undefined) {
      const {amount, unit} = parseQuantity(memory, 'M');
      setValue('nodes.cloud.memory', amount ?? null);
      setValue('nodes.cloud.memoryUnit', unit);
    }
    if (diskValue === undefined) {
      const {amount, unit} = parseQuantity(primaryDiskSize, 'G');
      setValue('nodes.cloud.diskSize', amount ?? null);
      setValue('nodes.cloud.diskUnit', unit);
    }
  }, [cpus, memory, primaryDiskSize, cpusValue, memoryValue, diskValue, setValue]);
}

/** "MB" for "M", "GiB" for "Gi". */
const unitName = (unit: string): string => (unit ? `${unit}B` : 'bytes');

function Fields(): ReactNode {
  const {control, setValue} = useFormContext<Form>();
  const {spec} = useCloud<KubevirtCloudSpec>();
  const [os = '', mode, storageClass, memoryUnit, diskUnit] = useWatch({
    control,
    name: [
      'nodes.os',
      'nodes.cloud.mode',
      'nodes.cloud.storageClass',
      'nodes.cloud.memoryUnit',
      'nodes.cloud.diskUnit',
    ],
  });
  const subnets = useSubnets(storageClass);
  const images = useOsImages();
  const storageClasses = useStorageClasses();
  // Loaded early, so that they are there when the user switches to instance types.
  usePreferences();
  useNodeDefaults();
  // Nothing is selected first, but an image is wrong for another system.
  useImageOfSystem('nodes.cloud.osImage', NO_IMAGES);
  useHiddenValue('nodes.cloud.subnetRequired', !!spec.vpcName || !!subnets.data?.length);

  const imageOptions = Object.entries(images.data?.standard?.operatingSystems?.[os] ?? {}).map(([version, link]) => ({
    value: link,
    label: `${version} - ${link}`,
  }));
  const storageClassOptions = nameOptions(sortBy(storageClasses.data, ({name}) => name));
  return (
    <>
      <ToggleGroup
        aria-label="Configuration"
        className="h-auto flex-wrap self-start"
        value={[mode]}
        onValueChange={([next]) => next && setValue('nodes.cloud.mode', next as Values['mode'])}
      >
        <ToggleGroupItem value="custom">Custom Configuration</ToggleGroupItem>
        <ToggleGroupItem value="instancetype">Instance Type</ToggleGroupItem>
      </ToggleGroup>
      {mode === 'custom' ? (
        <>
          <NumberField control={control} name="nodes.cloud.cpus" label="CPUs" required min={1} integer />
          <NumberField
            control={control}
            name="nodes.cloud.memory"
            label={`Memory (${unitName(memoryUnit)})`}
            required
            min={minMemory(memoryUnit)}
            integer={memoryUnit === 'M'}
          />
        </>
      ) : (
        <InstancetypeFields />
      )}
      <LookupField
        control={control}
        name="nodes.cloud.subnet"
        label="Subnet"
        description="Use specific subnet for the machines. VPC needs to be selected first to use this option."
        required={!!spec.vpcName || !!subnets.data?.length}
        lookup={subnets}
        options={(subnets.data ?? []).map(({name = '', cidr}) => ({
          value: name,
          label: cidr ? `${name} (${cidr})` : name,
        }))}
        fallback=""
      />
      <FieldGroup title="Primary Disk">
        <LookupField
          control={control}
          name="nodes.cloud.osImage"
          label="Operating System Image"
          required
          lookup={images}
          options={imageOptions}
          fallback=""
        />
        <LookupField
          control={control}
          name="nodes.cloud.storageClass"
          label="Storage Class"
          required
          lookup={storageClasses}
          options={storageClassOptions}
          fallback={storageClassOptions[0]?.value}
        />
        <NumberField
          control={control}
          name="nodes.cloud.diskSize"
          label={`Size (${unitName(diskUnit)})`}
          required
          min={minDisk(diskUnit)}
          integer={diskUnit === 'G'}
        />
      </FieldGroup>
      <SchedulingFields />
    </>
  );
}

/** The version of the selected image, for example "22.04". Only operating system profiles for this version fit. */
function useImageVersion({osImage}: Values): string | undefined {
  const {data} = useOsImages();
  return Object.values(data?.standard?.operatingSystems ?? {})
    .flatMap(versions => Object.entries(versions))
    .find(([, link]) => link === osImage)?.[0];
}

function useQuotaPayload(values: Values): QuotaPayload | undefined {
  const isCustom = values.mode === 'custom';
  const {data} = useInstancetypes();
  const instancetype = isCustom ? undefined : toInstancetypes(data).find(({id}) => id === values.instancetype);
  // The API reads numbers without a unit as mebibytes and gibibytes, as the classic UI sends them.
  const size = (amount: number | null | undefined, unit: string, usual: string): string | undefined =>
    amount ? `${amount}${unit === usual ? '' : unit}` : undefined;
  const cpus = isCustom ? values.cpus : instancetype?.cpus;
  const memory = isCustom ? size(values.memory, values.memoryUnit, 'M') : instancetype?.memory;
  const primaryDiskSize = size(values.diskSize, values.diskUnit, 'G');
  if (!cpus || !memory || !primaryDiskSize) {
    return undefined;
  }
  const accelerators = Object.entries(instancetype?.accelerators ?? {}).map(([name, count]) => [name, `${count}`]);
  return {
    kubevirtNodeSize: {
      cpus: `${cpus}`,
      memory,
      primaryDiskSize,
      ...(accelerators.length > 0 && {accelerators: Object.fromEntries(accelerators) as Record<string, string>}),
    } satisfies KubevirtNodeSize,
  };
}

/** Namespaced types come from Kubermatic, the ones of the whole cluster were added by an administrator. */
const describe = (matcher?: {kind?: string; name?: string}): string | undefined =>
  matcher?.name && `${matcher.name} (${matcher.kind?.includes('Cluster') ? 'custom' : 'kubermatic'})`;

const summary = (spec: KubevirtNodeSpec): SummaryLine[] => [
  ['CPUs', spec.cpus],
  ['Memory', spec.memory],
  ['Instance Type', describe(spec.instancetype)],
  ['Preference', describe(spec.preference)],
  ['Operating System Image', spec.primaryDiskOSImage],
  ['Storage Class', spec.primaryDiskStorageClassName],
  ['Size', spec.primaryDiskSize],
  ['Subnet', spec.subnet],
  ['Node Affinity Preset', spec.nodeAffinityPreset?.Type],
  ['Node Affinity Preset Key', spec.nodeAffinityPreset?.Key],
  ['Node Affinity Preset Values', spec.nodeAffinityPreset?.Values],
  [
    'Topology Spread Constraints',
    spec.topologySpreadConstraints?.map(
      ({topologyKey, maxSkew, whenUnsatisfiable}) => `${topologyKey}: ${maxSkew}, ${whenUnsatisfiable}`,
    ),
  ],
];

export const nodes = {
  schema,
  defaults,
  Fields,
  toSpec,
  summary,
  useQuotaPayload,
  useImageVersion,
} satisfies ProviderForm<object, Values, object, KubevirtNodeSpec>['nodes'];
