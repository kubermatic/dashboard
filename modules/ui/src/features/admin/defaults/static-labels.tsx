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
import {useQuery} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {listSystemLabels, type ResourceLabelMap, type StaticLabel} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {labelErrors} from '@/lib/labels';
import {SavedText, Tags, Toggle, useDraftList} from '../settings-form';

interface StaticLabelsProps {
  labels?: StaticLabel[];
  onSave: (labels: StaticLabel[]) => void;
}

/** Edits the labels, and saves the list as soon as all labels in it are complete and valid. */
export function StaticLabels({labels = [], onSave}: StaticLabelsProps): ReactNode {
  const restricted = useQuery({
    queryKey: ['system-labels'],
    queryFn: async ({signal}) => (await listSystemLabels({signal, throwOnError: true})).data as ResourceLabelMap,
    staleTime: Infinity,
  }).data?.cluster;
  const {rows, add, update, remove} = useDraftList(labels, {
    isEmpty,
    isValid: list => {
      const errors = keyErrors(list, restricted);
      return list.every(({values}, index) => !errors[index] && values?.length && !valuesError(values));
    },
    onSave,
  });
  const errors = keyErrors(rows, restricted);

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 && (
        <ul className="flex flex-col gap-4">
          {rows.map((label, index) => (
            <li key={index} className="flex flex-col gap-3 rounded-md border p-3">
              <SavedText
                label="Key"
                value={label.key}
                error={errors[index]}
                onSave={key => update(index, {key: key.trim()})}
              />
              <Tags
                label="Values"
                value={label.values}
                error={valuesError(label.values)}
                description={
                  label.key && !label.values?.length
                    ? 'Add at least one value to save this label.'
                    : 'Use comma, space or enter key as the separator.'
                }
                onChange={values => update(index, {values})}
              />
              <div className="flex flex-wrap items-center gap-4">
                <Toggle
                  label="Default"
                  checked={label.default}
                  disabled={label.protected}
                  onChange={checked => update(index, {default: checked})}
                />
                <Toggle
                  label="Protected"
                  checked={label.protected}
                  // Protected labels are always added to a cluster.
                  onChange={checked => update(index, {protected: checked, default: checked || label.default})}
                />
                <div className="ml-auto">
                  <RowAction
                    label={`Delete label ${label.key ?? ''}`.trim()}
                    icon={<Trash2 />}
                    allowed
                    onClick={() => remove(index)}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        className="w-fit"
        disabled={rows.some(isEmpty)}
        onClick={() => add({key: '', values: [], default: false, protected: false})}
      >
        <Plus />
        Add Label
      </Button>
    </div>
  );
}

const isEmpty = ({key, values}: StaticLabel): boolean => !key && !values?.length;

const keyErrors = (labels: StaticLabel[], restricted?: string[]): (string | undefined)[] => {
  const errors = labelErrors(
    labels.map(({key = ''}) => ({key, value: ''})),
    restricted,
  );
  return labels.map(({key, values}, index) =>
    !key && values?.length ? 'Key is required.' : (errors?.[index]?.key as string | undefined),
  );
};

const valuesError = (values: string[] = []): string | undefined =>
  values.map(value => labelErrors([{key: 'key', value}])?.[0]?.value as string | undefined).find(Boolean);
