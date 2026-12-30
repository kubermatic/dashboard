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
  Autocomplete,
  Combobox,
  Field,
  KeyValueEditor,
  MultiCombobox,
  type ComboboxItem,
  type KeyValueError,
  type KeyValuePair,
} from '@kubermatic/ui-kit';
import type {UseQueryResult} from '@tanstack/react-query';
import {useContext, useEffect, useRef, type ReactNode} from 'react';
import {useController, type Control, type FieldPath, type FieldValues} from 'react-hook-form';
import {CloudContext} from './cloud';

interface LookupFieldProps<T extends FieldValues> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the context and the output of a form do not matter here
  control: Control<T, any, any>;
  name: FieldPath<T>;
  label: string;
  /** From `useLookup`. */
  lookup: Pick<UseQueryResult, 'isFetching' | 'error' | 'data'>;
  options: readonly ComboboxItem[];
  description?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** Selects several values. */
  multiple?: boolean;
  /**
   * Is selected while the field is empty or has a value that does not exist. With `multiple`, an empty text removes
   * values that do not exist.
   */
  fallback?: string;
  /** The user made a selection, for example to clear a field that depends on it. */
  onSelect?: () => void;
}

/** A selection from what exists at the provider. */
export function LookupField<T extends FieldValues>(props: LookupFieldProps<T>): ReactNode {
  const {lookup, multiple, fallback, disabled} = props;
  const {field, fieldState} = useController({control: props.control, name: props.name});
  const {value, onChange} = field as {value?: string | string[]; onChange: (value: unknown) => void};

  const unknown = !multiple && !props.options.some(option => option.value === value);
  // Machines keep a value that the provider does not offer any more. Another one would replace all of them.
  const existing = !!useContext(CloudContext)?.clusterId && !fieldState.isDirty && !!value;
  const options =
    unknown && existing ? [...props.options, {value: value as string, label: value as string}] : props.options;
  const exists = (name?: string): boolean => options.some(option => option.value === name);
  const outdated =
    !!lookup.data &&
    fallback !== undefined &&
    (Array.isArray(value) ? !value.every(exists) : !exists(value) && (value ?? '') !== fallback);
  useEffect(() => {
    if (outdated) {
      onChange(Array.isArray(value) ? value.filter(exists) : fallback);
    }
  });

  const common = {
    options,
    disabled,
    loading: lookup.isFetching,
    placeholder: lookup.isFetching ? 'Loading...' : lookup.data && options.length === 0 ? 'None available' : '',
  };
  // A list that cannot be loaded should not keep anyone from seeing why.
  const error =
    fieldState.error?.message ?? (lookup.error ? `Could not be loaded: ${lookup.error.message}` : undefined);
  return (
    <Field label={props.label} description={props.description} required={props.required} error={error}>
      {multiple ? (
        <MultiCombobox {...common} value={(value as string[] | undefined) ?? []} onValueChange={onChange} />
      ) : (
        <Combobox
          {...common}
          value={(value as string | undefined) || null}
          clearable={!props.required}
          onValueChange={next => {
            onChange(next ?? '');
            props.onSelect?.();
          }}
        />
      )}
    </Field>
  );
}

/** Text for a size of machines, for example "cx22 (2 vCPU, 4 GB RAM)". */
export const sizeLabel = (name: string, cpus?: number, memoryGB?: number, ...more: (string | undefined)[]): string => {
  const parts = [cpus && `${cpus} vCPU`, memoryGB && `${memoryGB} GB RAM`, ...more].filter(Boolean);
  return parts.length ? `${name} (${parts.join(', ')})` : name;
};

interface SuggestFieldProps<T extends FieldValues> extends Omit<LookupFieldProps<T>, 'options' | 'multiple'> {
  options: readonly string[];
}

/** A text with suggestions from the provider. Other values are possible. */
export function SuggestField<T extends FieldValues>(props: SuggestFieldProps<T>): ReactNode {
  const {lookup, options, fallback, disabled} = props;
  const {field, fieldState} = useController({control: props.control, name: props.name});
  const {value, onChange} = field as {value?: string; onChange: (value: string) => void};

  // Fills in a first value once, so that the user can clear the field.
  const filled = useRef<string>(undefined);
  useEffect(() => {
    if (fallback && fallback !== filled.current && (!value || value === filled.current)) {
      filled.current = fallback;
      onChange(fallback);
    }
  }, [fallback, value, onChange]);

  return (
    <Field
      label={props.label}
      description={props.description}
      required={props.required}
      error={
        fieldState.error?.message ??
        (lookup.error ? `Suggestions could not be loaded: ${lookup.error.message}` : undefined)
      }
    >
      <Autocomplete
        options={[...new Set(options)]}
        value={value ?? ''}
        loading={lookup.isFetching}
        disabled={disabled}
        onValueChange={onChange}
      />
    </Field>
  );
}

interface PairsFieldProps<T extends FieldValues> extends Pick<LookupFieldProps<T>, 'control' | 'name' | 'label'> {
  addLabel: string;
  /** Errors by row, such as `labelErrors`. */
  validate: (pairs: readonly KeyValuePair[]) => (KeyValueError | undefined)[] | undefined;
}

/** Labels or tags with a key and a value. */
export function PairsField<T extends FieldValues>(props: PairsFieldProps<T>): ReactNode {
  const {field} = useController({control: props.control, name: props.name});
  const pairs = (field.value as KeyValuePair[] | undefined) ?? [];
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{props.label}</legend>
      <KeyValueEditor
        value={pairs}
        errors={props.validate(pairs)}
        onValueChange={field.onChange}
        addLabel={props.addLabel}
      />
    </fieldset>
  );
}
