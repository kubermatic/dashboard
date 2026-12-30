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

import {Button} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {useFieldArray, useFormContext, useWatch} from 'react-hook-form';
import {RowAction} from '@/components/action-button';
import {NumberField, SelectField, TagsField, TextField, toOptions} from '@/components/form-fields';
import {FieldGroup} from '../form-parts';
import type {Values} from './values';

export function SchedulingFields(): ReactNode {
  const {control} = useFormContext<{nodes: {cloud: Values}}>();
  const affinityType = useWatch({control, name: 'nodes.cloud.affinityType'});
  const {fields, append, remove} = useFieldArray({control, name: 'nodes.cloud.constraints'});
  return (
    <>
      <FieldGroup title="Advanced Scheduling Settings">
        <SelectField
          control={control}
          name="nodes.cloud.affinityType"
          label="Node Affinity Preset Type"
          description="Ensures that tenant nodes are hosted on particular nodes."
          options={toOptions(['hard', 'soft'])}
          clearable
        />
        {affinityType && (
          <>
            <TextField
              control={control}
              name="nodes.cloud.affinityKey"
              label="Node Affinity Preset Key"
              id="nodeAffinityPresetKey"
              required
            />
            <TagsField control={control} name="nodes.cloud.affinityValues" label="Node Affinity Preset Values" />
          </>
        )}
      </FieldGroup>
      <FieldGroup title="Topology Spread Constraints">
        {fields.map((field, index) => (
          <div key={field.id} className="flex items-end gap-2">
            <div className="grid min-w-0 grow gap-2 sm:grid-cols-[1fr_2fr_2fr]">
              <NumberField
                control={control}
                name={`nodes.cloud.constraints.${index}.maxSkew`}
                label="Max Skew"
                required
                min={1}
                integer
              />
              <TextField
                control={control}
                name={`nodes.cloud.constraints.${index}.topologyKey`}
                label="Topology Key"
                required
              />
              <SelectField
                control={control}
                name={`nodes.cloud.constraints.${index}.whenUnsatisfiable`}
                label="When Unsatisfiable"
                options={toOptions(['ScheduleAnyway', 'DoNotSchedule'])}
                required
              />
            </div>
            <RowAction label="Remove constraint" icon={<Trash2 />} allowed onClick={() => remove(index)} />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => append({maxSkew: 1, topologyKey: '', whenUnsatisfiable: ''})}
        >
          <Plus />
          Add Constraint
        </Button>
      </FieldGroup>
    </>
  );
}
