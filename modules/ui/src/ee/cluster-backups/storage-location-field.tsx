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

import {Combobox, Field} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {useStorageLocations} from './data';

interface StorageLocationFieldProps {
  projectId: string;
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
  error?: string;
}

export function StorageLocationField(props: StorageLocationFieldProps): ReactNode {
  const {projectId, value, onChange, disabled, error} = props;
  const locations = useStorageLocations(projectId);
  return (
    <Field label="Backup Storage Location" required error={error}>
      <Combobox
        options={(locations.data ?? []).map(({name, displayName}) => ({value: name!, label: displayName || name!}))}
        value={value || null}
        loading={locations.isPending}
        placeholder={locations.data?.length === 0 ? 'No Backup Storage Locations Available' : undefined}
        clearable={false}
        disabled={disabled}
        onValueChange={name => onChange(name ?? '')}
      />
    </Field>
  );
}
