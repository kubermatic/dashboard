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

import type {
  InstancetypeMatcher,
  VirtualMachineInstancetype,
  VirtualMachineInstancetypeList,
  VirtualMachinePreferenceList,
} from '@/api/generated';

/** An instance type or a preference. They exist per namespace and for the whole cluster. */
export interface Resource {
  /** Kind and name, which is what a machine refers to. */
  id: string;
  name: string;
  category: string;
  spec: string;
}

export interface Instancetype extends Resource {
  cpus?: number;
  /** With its unit, for example "8Gi". */
  memory?: string;
  gpus: number;
  /** How many of each device a machine gets, GPUs and other devices of the host. */
  accelerators: Record<string, number>;
}

interface Spec {
  cpu?: {guest?: number};
  memory?: {guest?: string};
  gpus?: {deviceName?: string}[];
  hostDevices?: {deviceName?: string}[];
}

// The kind is missing in answers of older versions of the API.
const INSTANCETYPE_KINDS: Record<string, string> = {
  kubermatic: 'VirtualMachineInstancetype',
  custom: 'VirtualMachineClusterInstancetype',
};
const PREFERENCE_KINDS: Record<string, string> = {
  kubermatic: 'VirtualMachinePreference',
  custom: 'VirtualMachineClusterPreference',
};

export const toId = ({kind = '', name = ''}: InstancetypeMatcher): string => `${kind}/${name}`;

export function toMatcher(id: string): {kind: string; name: string} {
  const [kind = '', name = ''] = id.split('/');
  return {kind, name};
}

function toResources(
  categories: Record<string, VirtualMachineInstancetype[]> = {},
  kinds: Record<string, string>,
): Resource[] {
  const resources = Object.entries(categories).flatMap(([category, items]) =>
    items.map(({name = '', kind = kinds[category], spec = ''}) => ({id: toId({kind, name}), name, category, spec})),
  );
  return resources.filter(({id}, index) => resources.findIndex(other => other.id === id) === index);
}

export const toPreferences = (list?: VirtualMachinePreferenceList): Resource[] =>
  toResources(list?.preferences, PREFERENCE_KINDS);

export const toInstancetypes = (list?: VirtualMachineInstancetypeList): Instancetype[] =>
  toResources(list?.instancetypes, INSTANCETYPE_KINDS).map(resource => {
    const {cpu, memory, gpus = [], hostDevices = []} = parse(resource.spec);
    const accelerators: Record<string, number> = {};
    for (const {deviceName} of [...gpus, ...hostDevices]) {
      if (deviceName) {
        accelerators[deviceName] = (accelerators[deviceName] ?? 0) + 1;
      }
    }
    return {...resource, cpus: cpu?.guest, memory: memory?.guest, gpus: gpus.length, accelerators};
  });

function parse(spec: string): Spec {
  try {
    return (JSON.parse(spec) as Spec | null) ?? {};
  } catch {
    return {};
  }
}

export function findByName(resources: readonly Resource[], id: string): Resource | undefined {
  const matches = resources.filter(({name}) => name === toMatcher(id).name);
  return matches.find(({category}) => category === 'custom') ?? matches[0];
}

const GIB: Record<string, number> = {Ki: 1 / 1024 ** 2, Mi: 1 / 1024, Gi: 1, Ti: 1024};

/** "8Gi" is 8. Undefined for units that are not binary. */
export function toGigabytes(memory = ''): number | undefined {
  const [, amount, unit] = /^(\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti)$/.exec(memory) ?? [];
  return unit ? Number((Number(amount) * GIB[unit]!).toFixed(2)) : undefined;
}

/** Splits "4000M" into the number for the form and the unit. */
export function parseQuantity(quantity?: string, defaultUnit = ''): {amount?: number; unit: string} {
  const [, amount, unit] = /^(\d+(?:\.\d+)?)([A-Za-z]*)$/.exec(quantity ?? '') ?? [];
  return amount ? {amount: Number(amount), unit: unit || defaultUnit} : {unit: defaultUnit};
}
