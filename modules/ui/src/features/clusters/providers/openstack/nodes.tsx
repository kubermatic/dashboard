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
import type {OpenstackCloudSpec, OpenstackNodeSpec} from '@/api/generated';
import {CheckField, NumberField, TextField, toOptions} from '@/components/form-fields';
import {useAdminSettings} from '@/data/settings';
import {tagErrors, toLabels, toPairs, toTexts} from '@/lib/labels';
import {integer, required} from '@/lib/validation';
import {sortBy, useCloud} from '../cloud';
import {nameOptions, useImageOfSystem} from '../form-parts';
import {useHiddenValue} from '../hidden-value';
import {LookupField, PairsField, sizeLabel} from '../lookup-field';
import type {ProviderForm} from '../types';
import {useAvailabilityZones, useFlavors, useImages, useServerGroups} from './lookups';

const MIN_DISK_SIZE = 10;
const MAX_DISK_SIZE = 16_000;
const diskSize = integer(MIN_DISK_SIZE, MAX_DISK_SIZE);

const schema = z
  .object({
    flavor: required,
    useCustomDisk: z.boolean(),
    /** Hidden. The administrator can demand a custom disk. */
    diskRequired: z.boolean(),
    diskSize: z.number().nullable(),
    availabilityZone: z.string(),
    image: required,
    /** The ID. */
    serverGroup: z.string(),
    useFloatingIP: z.boolean(),
    configDrive: z.boolean(),
    readyCheckPeriod: integer(1),
    readyCheckTimeout: integer(0),
    tags: z.custom<KeyValuePair[]>(pairs => !tagErrors(pairs as KeyValuePair[])),
  })
  .superRefine((values, context) => {
    // Without a size there is no custom disk.
    if (values.useCustomDisk && (values.diskRequired || values.diskSize !== null)) {
      const issue = diskSize.safeParse(values.diskSize).error?.issues[0];
      if (issue) {
        context.addIssue({code: 'custom', path: ['diskSize'], message: issue.message});
      }
    }
  });
type Values = z.infer<typeof schema>;

interface Form {
  nodes: {os?: string; cloud: Values};
}

const NO_IMAGES = {};

/** Sets an option that the datacenter or the cluster decides. */
function useEnforced(name: 'useFloatingIP' | 'configDrive' | 'useCustomDisk', value?: boolean): boolean {
  const {control, setValue} = useFormContext<Form>();
  const current = useWatch({control, name: `nodes.cloud.${name}`});
  useEffect(() => {
    if (value !== undefined && current !== value) {
      setValue(`nodes.cloud.${name}`, value);
    }
  }, [name, value, current, setValue]);
  return value !== undefined;
}

function Fields(): ReactNode {
  const {control} = useFormContext<Form>();
  const {clusterId, datacenter, spec} = useCloud<OpenstackCloudSpec>();
  const {enforceCustomDisk = false, enableImageDiscovery = false} =
    useAdminSettings().providerConfiguration?.openStack ?? {};
  const [os = '', image, useCustomDisk] = useWatch({
    control,
    name: ['nodes.os', 'nodes.cloud.image', 'nodes.cloud.useCustomDisk'],
  });
  const flavors = useFlavors();
  const zones = useAvailabilityZones();
  const serverGroups = useServerGroups();
  const images = useImages(os, enableImageDiscovery);

  const dc = datacenter.spec?.openstack;
  useImageOfSystem('nodes.cloud.image', dc?.images ?? NO_IMAGES);
  useHiddenValue('nodes.cloud.diskRequired', enforceCustomDisk);
  const isDiskEnforced = useEnforced('useCustomDisk', enforceCustomDisk || undefined);
  const isDriveEnforced = useEnforced('configDrive', dc?.enableConfigDrive || undefined);
  // An existing cluster without a pool cannot give its machines a floating IP.
  const hasNoPool = !!clusterId && !spec.floatingIPPool;
  const isIPFixed = useEnforced('useFloatingIP', dc?.enforceFloatingIP || (hasNoPool ? false : undefined));

  const sizes = sortBy(flavors.data, ({memory}) => memory);
  // The image of the datacenter can always be selected.
  const imageNames = sortBy(images.data, ({name}) => name).map(({name = ''}) => name);
  const imageOptions = toOptions([...new Set([image, ...imageNames])].filter(Boolean));
  return (
    <>
      <LookupField
        control={control}
        name="nodes.cloud.flavor"
        label="Flavor"
        required
        lookup={flavors}
        options={sizes.map(({slug = '', vcpus, memory = 0, disk}) => ({
          value: slug,
          label: sizeLabel(slug, vcpus, memory / 1024, disk ? `${disk} GB Disk` : undefined),
        }))}
        fallback={sizes[0]?.slug}
      />
      <CheckField
        control={control}
        name="nodes.cloud.useCustomDisk"
        label="Custom Disk"
        description={
          'An additional network storage volume will be created and used as the disk for the VM.' +
          (isDiskEnforced ? ' This is enforced by the administrator.' : '')
        }
        disabled={isDiskEnforced}
      />
      {useCustomDisk && (
        <NumberField
          control={control}
          name="nodes.cloud.diskSize"
          label="Disk Size in GB"
          required={enforceCustomDisk}
          min={MIN_DISK_SIZE}
          max={MAX_DISK_SIZE}
          integer
        />
      )}
      <LookupField
        control={control}
        name="nodes.cloud.availabilityZone"
        label="Availability Zone"
        lookup={zones}
        options={nameOptions(sortBy(zones.data, ({name}) => name))}
        fallback=""
      />
      {enableImageDiscovery ? (
        <LookupField
          control={control}
          name="nodes.cloud.image"
          label="Image"
          required
          disabled={images.isFetching || imageOptions.length <= 1}
          lookup={images}
          options={imageOptions}
        />
      ) : (
        <TextField control={control} name="nodes.cloud.image" label="Image" required disabled />
      )}
      <LookupField
        control={control}
        name="nodes.cloud.serverGroup"
        label="Server Group"
        lookup={serverGroups}
        options={sortBy(serverGroups.data, ({name}) => name).map(({id = '', name = ''}) => ({value: id, label: name}))}
        fallback=""
      />
      <CheckField
        control={control}
        name="nodes.cloud.useFloatingIP"
        label="Allocate Floating IP"
        description={
          dc?.enforceFloatingIP
            ? 'Floating IP usage is enforced by selected datacenter'
            : hasNoPool
              ? 'The cluster has no floating IP pool.'
              : undefined
        }
        disabled={isIPFixed}
      />
      <CheckField
        control={control}
        name="nodes.cloud.configDrive"
        label="Enable Config Drive"
        description={isDriveEnforced ? 'Config Drive usage is enforced by selected datacenter' : undefined}
        disabled={isDriveEnforced}
      />
      <NumberField
        control={control}
        name="nodes.cloud.readyCheckPeriod"
        label="Instance Ready Check Period"
        description="Time in seconds between running a check for instance ready status."
        required
        min={1}
        integer
      />
      <NumberField
        control={control}
        name="nodes.cloud.readyCheckTimeout"
        label="Instance Ready Check Timeout"
        description="Time in seconds to wait for instance to be in ready status before timing out. Set to 0 to disable timeout."
        required
        min={0}
        integer
      />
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

/** Reads a duration of Go, for example "1m30s". */
export function toSeconds(duration: string): number {
  const seconds: Record<string, number> = {h: 3600, m: 60, s: 1};
  return [...duration.matchAll(/(\d+(?:\.\d+)?)(h|m(?!s)|s)/g)].reduce(
    (sum, [, amount, unit]) => sum + Number(amount) * seconds[unit!]!,
    0,
  );
}

const defaults = (spec?: OpenstackNodeSpec): Values => ({
  flavor: spec?.flavor ?? '',
  useCustomDisk: !!spec?.diskSize,
  diskRequired: false,
  diskSize: spec?.diskSize ?? null,
  availabilityZone: spec?.availabilityZone ?? '',
  image: spec?.image ?? '',
  serverGroup: spec?.serverGroup ?? '',
  useFloatingIP: spec?.useFloatingIP ?? false,
  configDrive: spec?.configDrive ?? false,
  readyCheckPeriod: toSeconds(spec?.instanceReadyCheckPeriod || '5s'),
  readyCheckTimeout: toSeconds(spec?.instanceReadyCheckTimeout || '120s'),
  tags: toPairs(spec?.tags),
});

const toSpec = (values: Values): OpenstackNodeSpec => ({
  flavor: values.flavor,
  image: values.image,
  useFloatingIP: values.useFloatingIP,
  diskSize: (values.useCustomDisk && values.diskSize) || undefined,
  availabilityZone: values.availabilityZone,
  instanceReadyCheckPeriod: `${values.readyCheckPeriod}s`,
  instanceReadyCheckTimeout: `${values.readyCheckTimeout}s`,
  serverGroup: values.serverGroup,
  configDrive: values.configDrive,
  tags: toLabels(values.tags),
});

export const nodes = {
  schema,
  defaults,
  Fields,
  toSpec,
  summary: spec => [
    ['Flavor', spec.flavor],
    ['Custom Disk Size', spec.diskSize],
    ['Availability Zone', spec.availabilityZone],
    ['Image', spec.image],
    ['Server Group', spec.serverGroup],
    ['Instance Ready Check Period', spec.instanceReadyCheckPeriod],
    ['Instance Ready Check Timeout', spec.instanceReadyCheckTimeout],
    ['Allocate Floating IP', spec.useFloatingIP],
    ['Enable Config Drive', spec.configDrive],
    ['Provider Tags', toTexts(spec.tags)],
  ],
  useQuotaPayload: ({flavor, useCustomDisk, diskSize: size}) => {
    const {data} = useFlavors();
    const selected = data?.find(({slug}) => slug === flavor);
    return selected && {diskSizeGB: useCustomDisk ? size : null, openstackSize: selected};
  },
} satisfies ProviderForm<object, Values, object, OpenstackNodeSpec>['nodes'];
