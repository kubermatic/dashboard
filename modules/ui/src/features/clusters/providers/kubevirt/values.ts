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

import {z} from 'zod';
import type {KubevirtNodeSpec} from '@/api/generated';
import {required, resourceName} from '@/lib/validation';
import {parseQuantity, toId, toMatcher} from './instancetypes';

const affinityValue = resourceName('Field');
const amount = z.number().nullish();

export const schema = z
  .object({
    mode: z.enum(['custom', 'instancetype']),
    instancetype: z.string(),
    preference: z.string(),
    /** These three are undefined until the defaults of the datacenter are filled in. */
    cpus: amount,
    memory: amount,
    diskSize: amount,
    /** "M" and "G" for new machines. Existing ones may have others, for example "Gi". */
    memoryUnit: z.string(),
    diskUnit: z.string(),
    subnet: z.string(),
    /** Hidden. */
    subnetRequired: z.boolean(),
    osImage: required,
    storageClass: required,
    affinityType: z.string(),
    affinityKey: z.string(),
    affinityValues: z.array(z.string()),
    constraints: z.array(
      z.object({
        maxSkew: z.number('Required').min(1, 'Minimum is 1.'),
        topologyKey: required,
        whenUnsatisfiable: required,
      }),
    ),
  })
  .superRefine((values, context) => {
    const fail = (message: string, ...path: (string | number)[]): void =>
      context.addIssue({code: 'custom', path, message});
    const checkAmount = (key: 'cpus' | 'memory' | 'diskSize', min: number): void => {
      const value = values[key];
      if (value == null) {
        fail('Required', key);
      } else if (value < min) {
        fail(`Minimum is ${min}.`, key);
      }
    };

    if (values.mode === 'custom') {
      checkAmount('cpus', 1);
      checkAmount('memory', minMemory(values.memoryUnit));
    } else if (!values.instancetype) {
      fail('Required', 'instancetype');
    }
    checkAmount('diskSize', minDisk(values.diskUnit));
    if (values.subnetRequired && !values.subnet) {
      fail('Required', 'subnet');
    }
    if (values.affinityType) {
      if (!values.affinityKey) {
        fail('Required', 'affinityKey');
      }
      const invalid = values.affinityValues.map(value => affinityValue.safeParse(value)).find(({success}) => !success);
      if (invalid) {
        fail(invalid.error!.issues[0]!.message, 'affinityValues');
      }
    }
    values.constraints.forEach(({topologyKey}, index) => {
      if (topologyKey && values.constraints.findIndex(other => other.topologyKey === topologyKey) < index) {
        fail('Key is not unique.', 'constraints', index, 'topologyKey');
      }
    });
  });

export type Values = z.infer<typeof schema>;

export const minMemory = (unit: string): number => (unit === 'M' ? 1000 : 1);
export const minDisk = (unit: string): number => (unit === 'G' ? 10 : 1);

export function defaults(spec?: KubevirtNodeSpec): Values {
  const memory = parseQuantity(spec?.memory, 'M');
  const disk = parseQuantity(spec?.primaryDiskSize, 'G');
  const affinity = spec?.nodeAffinityPreset;
  return {
    mode: spec?.instancetype ? 'instancetype' : 'custom',
    instancetype: spec?.instancetype ? toId(spec.instancetype) : '',
    preference: spec?.preference ? toId(spec.preference) : '',
    cpus: spec?.cpus ? Number(spec.cpus) : undefined,
    memory: memory.amount,
    memoryUnit: memory.unit,
    diskSize: disk.amount,
    diskUnit: disk.unit,
    subnet: spec?.subnet ?? '',
    subnetRequired: false,
    osImage: spec?.primaryDiskOSImage ?? '',
    storageClass: spec?.primaryDiskStorageClassName ?? '',
    affinityType: affinity?.Type ?? '',
    affinityKey: affinity?.Key ?? '',
    affinityValues: affinity?.Values ?? [],
    constraints: (spec?.topologySpreadConstraints ?? []).map(
      ({maxSkew = 1, topologyKey = '', whenUnsatisfiable = ''}) => ({maxSkew, topologyKey, whenUnsatisfiable}),
    ),
  };
}

const quantity = (value: number | null | undefined, unit: string): string => (value == null ? '' : `${value}${unit}`);

export function toSpec(values: Values): KubevirtNodeSpec {
  const isCustom = values.mode === 'custom';
  const hasAffinity = !!values.affinityType;
  return {
    cpus: isCustom ? quantity(values.cpus, '') : '',
    memory: isCustom ? quantity(values.memory, values.memoryUnit) : '',
    // The API refuses a type together with CPUs and memory.
    ...(!isCustom && {
      instancetype: toMatcher(values.instancetype),
      preference: values.preference ? toMatcher(values.preference) : undefined,
    }),
    subnet: values.subnet,
    primaryDiskOSImage: values.osImage,
    primaryDiskStorageClassName: values.storageClass,
    primaryDiskSize: quantity(values.diskSize, values.diskUnit),
    nodeAffinityPreset: {
      Type: values.affinityType,
      Key: hasAffinity ? values.affinityKey : '',
      Values: hasAffinity ? values.affinityValues : [],
    },
    topologySpreadConstraints: values.constraints,
  };
}
