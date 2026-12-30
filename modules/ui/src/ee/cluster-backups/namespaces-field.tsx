//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {Field, MultiCombobox} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {z} from 'zod';
import {CheckboxField} from './checkbox-field';

export interface Namespaces {
  all: boolean;
  names: string[];
}

export const ALL_NAMESPACES: Namespaces = {all: true, names: []};

export const namespacesSchema = z
  .object({all: z.boolean(), names: z.array(z.string())})
  .refine(({all, names}) => all || names.length > 0, 'Required');

/** The API takes all namespaces when none are given. */
export const includedNamespaces = ({all, names}: Namespaces): {includedNamespaces?: string[]} =>
  all ? {} : {includedNamespaces: names};

interface NamespacesFieldProps {
  /** For example "Backup All Namespaces". */
  allLabel: string;
  description: string;
  options: readonly string[];
  loading: boolean;
  value: Namespaces;
  onChange: (value: Namespaces) => void;
  error?: string;
}

export function NamespacesField(props: NamespacesFieldProps): ReactNode {
  const {allLabel, description, options, loading, value, onChange, error} = props;
  return (
    <>
      <CheckboxField label={allLabel} checked={value.all} onChange={all => onChange({...value, all})} />
      {!value.all && (
        <Field label="Namespaces" description={description} error={error} required>
          <MultiCombobox
            options={options}
            value={value.names}
            loading={loading}
            emptyMessage="No Namespaces Available"
            onValueChange={names => onChange({...value, names})}
          />
        </Field>
      )}
    </>
  );
}
