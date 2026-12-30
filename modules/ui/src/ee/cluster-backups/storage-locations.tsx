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

import {CopyButton, ListPage, StatusBadge, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteClusterBackupStorageLocation} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {usePermission} from '@/lib/permissions';
import {phaseStatus, storageLocationsKey, useStorageLocations, type StorageLocation} from './data';
import {StorageLocationDialog} from './storage-location-dialog';

export function StorageLocationsPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const {enableClusterBackups} = useAdminSettings();
  const locations = useStorageLocations(projectId);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<StorageLocation>();
  const [deleting, setDeleting] = useState<StorageLocation>();

  if (!enableClusterBackups) {
    return null;
  }

  const columns: ColumnDef<StorageLocation>[] = [
    {
      id: 'status',
      header: 'Status',
      accessorFn: ({status}) => phaseStatus(status?.phase).text,
      cell: ({row}) => <LocationStatus location={row.original} />,
    },
    {id: 'name', header: 'Name', accessorFn: ({displayName}) => displayName},
    {id: 'bucket', header: 'Bucket', accessorFn: ({spec}) => spec?.objectStorage?.bucket},
    {id: 'region', header: 'Region', accessorFn: ({spec}) => spec?.config?.region},
    {
      id: 'validation',
      header: 'Last Validation Time',
      accessorFn: ({status}) => status?.lastValidationTime,
      cell: ({row}) => <RelativeTime value={row.original.status?.lastValidationTime} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: location}}) => (
        <div className="flex justify-end gap-1">
          {/* Angular asks for the same permission. */}
          <RowAction
            label="Edit"
            icon={<Pencil />}
            allowed={can('clusterbackups', 'create')}
            onClick={() => setEditing(location)}
          />
          <RowAction
            label="Delete Backup Storage Location"
            icon={<Trash2 />}
            allowed={can('clusterbackups', 'delete')}
            onClick={() => setDeleting(location)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Backup Storage Locations"
        actions={
          <PageAction
            label="Create Backup Storage Location"
            icon={<Plus />}
            allowed={can('clusterbackups', 'create')}
            onClick={() => setAdding(true)}
          />
        }
        data={locations.data ?? []}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={locations.isPending}
        error={locations.data ? undefined : locations.error}
        onRetry={() => void locations.refetch()}
        emptyMessage="No storages available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <StorageLocationDialog projectId={projectId} onClose={() => setAdding(false)} />}
      {editing && (
        <StorageLocationDialog projectId={projectId} location={editing} onClose={() => setEditing(undefined)} />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Backup Storage Location"
          description={
            <>
              Delete <b>{deleting.displayName}</b> Backup Storage Location permanently?
            </>
          }
          confirmLabel="Delete Backup Storage Location"
          verify={deleting.displayName}
          onDelete={() =>
            deleteClusterBackupStorageLocation({
              path: {project_id: projectId, cbsl_name: deleting.name!},
              throwOnError: true,
            })
          }
          success={`Deleting the ${deleting.name} backup storage location`}
          invalidate={[storageLocationsKey(projectId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

function LocationStatus({location: {status}}: {location: StorageLocation}): ReactNode {
  const {tone, text} = phaseStatus(status?.phase);
  return (
    <span className="flex items-center gap-1">
      <StatusBadge tone={tone} title={status?.message}>
        {text}
      </StatusBadge>
      {status?.phase !== 'Available' && status?.message && (
        <CopyButton value={status.message} label="Copy error message" />
      )}
    </span>
  );
}
