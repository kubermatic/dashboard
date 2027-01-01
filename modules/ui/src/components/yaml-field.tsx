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

import {Field, Textarea} from '@kubermatic/ui-kit';
import {dump, load} from 'js-yaml';
import type {ReactNode} from 'react';
import {z} from 'zod';

interface YamlFieldProps {
  id?: string;
  label: string;
  description?: ReactNode;
  value: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  required?: boolean;
  readOnly?: boolean;
  rows?: number;
}

/** A text field for YAML. Validate the value with `yamlText`. */
export function YamlField({id, label, description, value, onChange, rows = 12, ...props}: YamlFieldProps): ReactNode {
  return (
    <Field label={label} description={description} error={props.error} required={props.required}>
      <Textarea
        id={id}
        rows={rows}
        spellCheck={false}
        className="font-mono text-xs"
        value={value}
        readOnly={props.readOnly}
        onBlur={props.onBlur}
        onChange={event => onChange?.(event.target.value)}
      />
    </Field>
  );
}

export const toYaml = (value: unknown): string => (value === undefined || value === null ? '' : dump(value));

/** Returns undefined for an empty text. Throws if the text is not valid YAML. */
export const fromYaml = <T,>(text: string): T | undefined => (load(text) as T | null | undefined) ?? undefined;

/** Accepts an empty text and any YAML object or list. */
export const yamlText = z.string().superRefine((text, context) => {
  try {
    const value = fromYaml<unknown>(text);
    if (value !== undefined && typeof value !== 'object') {
      context.addIssue({code: 'custom', message: 'Enter YAML with keys and values.'});
    }
  } catch (error) {
    context.addIssue({code: 'custom', message: `Invalid YAML: ${(error as Error).message.split('\n')[0]}`});
  }
});

export const requiredYaml = z.string().min(1, 'Required').pipe(yamlText);

/** A group of recording or alerting rules. The API takes the name from the data, and refuses groups without one. */
export const ruleGroupYaml = requiredYaml.refine(text => {
  try {
    return !!fromYaml<{name?: string}>(text)?.name;
  } catch {
    return true; // reported as invalid YAML
  }
}, 'The rule group needs a name.');
