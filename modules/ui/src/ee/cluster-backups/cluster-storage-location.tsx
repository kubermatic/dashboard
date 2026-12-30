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

import {Button, Combobox, Field} from '@kubermatic/ui-kit';
import {Plus} from '@kubermatic/ui-kit/icons';
import {useEffect, useState, type ReactNode} from 'react';
import {usePermission} from '@/lib/permissions';
import {useStorageLocations} from './data';
import {StorageLocationDialog} from './storage-location-dialog';

interface ClusterStorageLocationProps {
  projectId: string;
  value: string;
  onChange: (name: string) => void;
  error?: string;
}

/** Where the backups of a cluster are stored, with the option to add a location. */
export function ClusterStorageLocation({projectId, value, onChange, error}: ClusterStorageLocationProps): ReactNode {
  const locations = useStorageLocations(projectId);
  const can = usePermission(projectId);
  const [adding, setAdding] = useState(false);
  const available = locations.data?.filter(({status}) => status?.phase?.toLowerCase() === 'available');

  const isGone = !!value && !!available && !available.some(({name}) => name === value);
  useEffect(() => {
    if (isGone) {
      onChange('');
    }
  }, [isGone, onChange]);

  return (
    <>
      <Field label="Backup Storage Location" required error={error}>
        <Combobox
          options={(available ?? []).map(({name, displayName}) => ({value: name!, label: displayName || name!}))}
          value={value || null}
          loading={locations.isPending}
          placeholder={available?.length === 0 ? 'No Backup Storage Locations Available' : undefined}
          clearable={false}
          onValueChange={name => onChange(name ?? '')}
        />
      </Field>
      {can('clusterbackups', 'create') && (
        <Button type="button" variant="outline" className="self-start" onClick={() => setAdding(true)}>
          <Plus />
          Add Backup Storage Location
        </Button>
      )}
      {adding && (
        // The dialog is a form of its own. Its events must not submit the form around this field.
        <div className="contents" onSubmit={event => event.stopPropagation()}>
          <StorageLocationDialog projectId={projectId} onClose={() => setAdding(false)} />
        </div>
      )}
    </>
  );
}
