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
import {Autocomplete, Button, Field, KeyValueEditor, type KeyValuePair} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useController, useFormContext, useWatch} from 'react-hook-form';
import {RowAction} from '@/components/action-button';
import {labelErrors, toPairs} from '@/lib/labels';
import type {SpecRules} from './rules';
import {annotationErrors, defaultNodeSelector, type SpecValues} from './values';

interface Form {
  cluster: SpecValues;
}

/** Labels of the cluster. Administrators can offer keys with values, and protect them. */
export function LabelsField({rules}: {rules: SpecRules}): ReactNode {
  const {control} = useFormContext<Form>();
  const {field} = useController({control, name: 'cluster.labels'});
  const selector = Object.entries(defaultNodeSelector(useWatch({control, name: 'cluster'})));
  const labels = field.value;
  const offered = rules.staticLabels.filter(({key}) => key);
  // Labels with offered values have a row of their own. Not while the user types such a key, the text would move away.
  const [managed, setManaged] = useState(() =>
    offered.flatMap(({key = ''}) => (labels.some(label => label.key === key) ? key : [])),
  );
  const isManaged = (label: KeyValuePair): boolean =>
    managed.includes(label.key) && labels.find(({key}) => key === label.key) === label;
  const own = labels.filter(label => !isManaged(label));
  const unused = offered.filter(({key}) => !labels.some(label => label.key === key));
  const errors = labelErrors(labels, rules.restrictedLabels);

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">Labels</legend>
      {selector.length > 0 && (
        <p className="text-xs text-muted-foreground">
          The cluster also gets the {selector.length > 1 ? 'labels' : 'label'}{' '}
          <b>{selector.map(pair => pair.join('=')).join(', ')}</b> from the Pod Node Selector Configuration.
        </p>
      )}
      {labels.filter(isManaged).map(({key, value}) => {
        const {values = [], protected: isProtected} = offered.find(label => label.key === key) ?? {};
        return (
          <div key={key} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={key} error={errors?.[labels.findIndex(label => label.key === key)]?.value}>
                <Autocomplete
                  options={values}
                  value={value}
                  onValueChange={next =>
                    field.onChange(
                      labels.map(label => (isManaged(label) && label.key === key ? {key, value: next} : label)),
                    )
                  }
                />
              </Field>
            </div>
            <RowAction
              label={`Remove ${key}`}
              icon={<Trash2 />}
              allowed={!isProtected}
              reason="This label is required by your admin."
              onClick={() => field.onChange(labels.filter(label => !isManaged(label) || label.key !== key))}
            />
          </div>
        );
      })}
      <KeyValueEditor
        value={own}
        errors={own.map(label => errors?.[labels.indexOf(label)])}
        onValueChange={next => field.onChange([...labels.filter(isManaged), ...next])}
        addLabel="Add Label"
      />
      {unused.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Suggested labels:</span>
          {unused.map(({key = '', values = []}) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Add label ${key}`}
              onClick={() => {
                setManaged([...managed, key]);
                field.onChange([{key, value: values[0] ?? ''}, ...labels]);
              }}
            >
              <Plus />
              {key}
            </Button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Annotations of the cluster. Hidden ones stay as they are, protected ones are shown only. */
export function AnnotationsField({rules}: {rules: SpecRules}): ReactNode {
  const {control} = useFormContext<Form>();
  const {field} = useController({control, name: 'cluster.annotations'});
  const {hiddenAnnotations, protectedAnnotations} = rules;
  const locked = toPairs(useWatch({control, name: 'cluster.lockedAnnotations'}));
  const shown = locked.filter(({key}) => !hiddenAnnotations.includes(key));

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">Annotations</legend>
      {shown.length > 0 && <KeyValueEditor value={shown} onValueChange={() => undefined} readOnly />}
      <KeyValueEditor
        value={field.value}
        errors={annotationErrors(field.value, [...hiddenAnnotations, ...protectedAnnotations])}
        onValueChange={field.onChange}
        addLabel="Add Annotation"
      />
    </fieldset>
  );
}
