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
  Checkbox,
  Field,
  FilterSelect,
  Input,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TagInput,
  Textarea,
} from '@kubermatic/ui-kit';
import {useId, type ReactNode} from 'react';
import {useController, type Control, type FieldPath, type FieldValues} from 'react-hook-form';
import {YamlField} from './yaml-field';

export interface Option {
  value: string;
  label: string;
}

interface FormFieldProps<T extends FieldValues> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the context and the output of a form do not matter here
  control: Control<T, any, any>;
  name: FieldPath<T>;
  id?: string;
  label: string;
  description?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/** What `Field` needs, and the state of the value. */
function useField<T extends FieldValues>(props: FormFieldProps<T>) {
  const {field, fieldState} = useController({control: props.control, name: props.name});
  const {label, description, required} = props;
  return {field, frame: {label, description, required, error: fieldState.error?.message}};
}

interface TextFieldProps<T extends FieldValues> extends FormFieldProps<T> {
  /** Hides what the user types. */
  secret?: boolean;
  multiline?: boolean;
}

export function TextField<T extends FieldValues>({secret, multiline, ...props}: TextFieldProps<T>): ReactNode {
  const {field, frame} = useField(props);
  const {id, disabled, placeholder} = props;
  const input = {...field, value: field.value ?? '', id, disabled, placeholder};
  return (
    <Field {...frame}>
      {multiline ? (
        <Textarea rows={8} spellCheck={false} autoComplete="off" className="font-mono text-xs" {...input} />
      ) : (
        // "new-password" keeps password managers from filling in the password of the user.
        <Input type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'} {...input} />
      )}
    </Field>
  );
}

interface NumberFieldProps<T extends FieldValues> extends FormFieldProps<T> {
  min?: number;
  max?: number;
  /** Whole numbers only. */
  integer?: boolean;
}

export function NumberField<T extends FieldValues>({min, max, integer, ...props}: NumberFieldProps<T>): ReactNode {
  const {field, frame} = useField(props);
  return (
    <Field {...frame}>
      <NumberInput
        id={props.id}
        value={field.value ?? null}
        min={min}
        max={max}
        disabled={props.disabled}
        format={{useGrouping: false, maximumFractionDigits: integer ? 0 : 6}}
        onValueChange={field.onChange}
        onBlur={field.onBlur}
      />
    </Field>
  );
}

interface SelectFieldProps<T extends FieldValues> extends FormFieldProps<T> {
  options: readonly Option[];
  /** What the list shows for an option. The field itself shows the label. */
  renderOption?: (option: Option) => ReactNode;
  /** Offers an entry for "no value". */
  clearable?: boolean;
}

export function SelectField<T extends FieldValues>({
  options,
  clearable,
  renderOption,
  ...props
}: SelectFieldProps<T>): ReactNode {
  const {field, frame} = useField(props);
  const items = clearable && field.value ? [{value: '', label: 'None'}, ...options] : options;
  return (
    <Field {...frame}>
      <Select
        items={items}
        value={field.value || null}
        disabled={props.disabled}
        onValueChange={value => field.onChange(value ?? '')}
      >
        <SelectTrigger id={props.id} className="w-full" onBlur={field.onBlur}>
          <SelectValue placeholder={props.placeholder ?? 'Select'} />
        </SelectTrigger>
        <SelectContent>
          {items.map(option => (
            <SelectItem key={option.value} value={option.value}>
              {renderOption && option.value ? renderOption(option) : option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

/** A list of texts. Comma, space and enter separate them. */
export function TagsField<T extends FieldValues>(props: FormFieldProps<T>): ReactNode {
  const {field, frame} = useField(props);
  return (
    <Field {...frame} description={frame.description ?? 'Use comma, space or enter key as the separator.'}>
      <TagInput
        value={field.value ?? []}
        commitKeys={['Enter', ',', ' ']}
        placeholder={props.placeholder ?? ''}
        disabled={props.disabled}
        onValueChange={tags => {
          field.onChange([...new Set(tags.flatMap(tag => tag.split(/[,\s]+/)).filter(Boolean))]);
          field.onBlur();
        }}
      />
    </Field>
  );
}

export function CheckField<T extends FieldValues>(props: FormFieldProps<T>): ReactNode {
  const {field} = useField(props);
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label className="flex w-fit items-center gap-2 text-sm">
        <Checkbox
          id={props.id}
          checked={!!field.value}
          disabled={props.disabled}
          aria-describedby={props.description ? descriptionId : undefined}
          onCheckedChange={checked => field.onChange(checked)}
        />
        {props.label}
      </label>
      {props.description && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {props.description}
        </p>
      )}
    </div>
  );
}

export function YamlFormField<T extends FieldValues>(props: FormFieldProps<T>): ReactNode {
  const {field, frame} = useField(props);
  return (
    <YamlField {...frame} id={props.id} value={field.value ?? ''} onChange={field.onChange} onBlur={field.onBlur} />
  );
}

const ALL = 'all';

interface FilterProps {
  label: string;
  options: readonly Option[];
  /** Empty for all. */
  value: string;
  onChange: (value: string) => void;
}

/** Limits a list to one value. */
export function Filter({label, options, value, onChange}: FilterProps): ReactNode {
  return (
    <FilterSelect
      label={label}
      value={value || ALL}
      options={[{value: ALL, label: 'All'}, ...options]}
      onValueChange={next => onChange(!next || next === ALL ? '' : next)}
    />
  );
}

export const toOptions = (values: readonly string[], label: (value: string) => string = value => value): Option[] =>
  values.map(value => ({value, label: label(value)}));
