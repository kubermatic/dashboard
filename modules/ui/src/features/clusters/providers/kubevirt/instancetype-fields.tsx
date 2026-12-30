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

import {
  Button,
  CodeBlock,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kubermatic/ui-kit';
import {useEffect, useState, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import {LookupField, sizeLabel} from '../lookup-field';
import {
  findByName,
  toGigabytes,
  toInstancetypes,
  toPreferences,
  type Instancetype,
  type Resource,
} from './instancetypes';
import {useInstancetypes, usePreferences} from './lookups';
import type {Values} from './values';

/**
 * Selects the entry with the same name when a value has no kind or a wrong one, as in machines from before the API knew
 * the kind.
 */
function useCorrectKind(name: 'nodes.cloud.instancetype' | 'nodes.cloud.preference', resources: Resource[]): void {
  const {control, setValue} = useFormContext<{nodes: {cloud: Values}}>();
  const id = useWatch({control, name});
  const exists = resources.some(resource => resource.id === id);
  const corrected = id && !exists ? findByName(resources, id)?.id : undefined;
  useEffect(() => {
    if (corrected) {
      setValue(name, corrected);
    }
  }, [corrected, name, setValue]);
}

const label = ({name, cpus, memory, gpus}: Instancetype): string => {
  const gigabytes = toGigabytes(memory);
  return sizeLabel(
    name,
    cpus,
    gigabytes,
    gigabytes ? undefined : memory,
    gpus ? `${gpus} ${gpus === 1 ? 'GPU' : 'GPUs'}` : undefined,
  );
};

const categoryName = (category: string): string => (category === 'kubermatic' ? 'Kubermatic' : 'Custom');

export function InstancetypeFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: Values}}>();
  const [instancetypeId, preferenceId] = useWatch({
    control,
    name: ['nodes.cloud.instancetype', 'nodes.cloud.preference'],
  });
  const [showDetails, setShowDetails] = useState(false);
  const instancetypeLookup = useInstancetypes();
  const preferenceLookup = usePreferences();

  const instancetypes = toInstancetypes(instancetypeLookup.data);
  const preferences = toPreferences(preferenceLookup.data);
  useCorrectKind('nodes.cloud.instancetype', instancetypes);
  useCorrectKind('nodes.cloud.preference', preferences);
  const instancetype = instancetypes.find(({id}) => id === instancetypeId);
  const preference = preferences.find(({id}) => id === preferenceId);
  const sorted = [false, true].flatMap(custom =>
    [false, true].flatMap(gpu =>
      instancetypes.filter(({category, gpus}) => (category === 'custom') === custom && gpus > 0 === gpu),
    ),
  );
  return (
    <>
      <LookupField
        control={control}
        name="nodes.cloud.instancetype"
        label="Instance Type"
        required
        lookup={instancetypeLookup}
        options={sorted.map(type => ({
          value: type.id,
          label: label(type),
          group: `${categoryName(type.category)} ${type.gpus ? 'GPU' : 'CPU'}`,
        }))}
        fallback=""
      />
      <LookupField
        control={control}
        name="nodes.cloud.preference"
        label="Preference"
        description={instancetypeId ? undefined : 'Please select an instance type first.'}
        disabled={!instancetypeId}
        lookup={preferenceLookup}
        options={preferences.map(({id, name, category}) => ({value: id, label: name, group: categoryName(category)}))}
        fallback=""
      />
      {instancetype && (
        <Button type="button" variant="outline" className="self-start" onClick={() => setShowDetails(true)}>
          View Details
        </Button>
      )}
      {instancetype && showDetails && (
        <Dialog open onOpenChange={open => !open && setShowDetails(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Instance Type {preference && 'and Preference '}Details</DialogTitle>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <Details title="Instance Type" resource={instancetype} />
              {preference && <Details title="Preference" resource={preference} />}
            </DialogBody>
            <DialogFooter>
              <Button type="button" onClick={() => setShowDetails(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function Details({title, resource: {name, spec}}: {title: string; resource: Resource}): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm font-medium">
        {title}: {name}
      </h3>
      <CodeBlock language="json">{format(spec)}</CodeBlock>
    </div>
  );
}

function format(spec: string): string {
  try {
    return JSON.stringify(JSON.parse(spec), null, 2);
  } catch {
    return spec;
  }
}
