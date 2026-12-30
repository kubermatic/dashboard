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

import {ListPage, Spinner, type ColumnDef} from '@kubermatic/ui-kit';
import {Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteEtcdRestore, type EtcdRestore} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {restoresKey, useRestores} from '@/data/backups';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {usePermission} from '@/lib/permissions';
import {IfBackupsEnabled, useClusterName} from './list';

export function RestoresPage(): ReactNode {
  return (
    <IfBackupsEnabled>
      <Restores />
    </IfBackupsEnabled>
  );
}

function Restores(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const clusterName = useClusterName(projectId);
  const restores = useRestores(projectId);
  const [deleting, setDeleting] = useState<EtcdRestore>();

  const columns: ColumnDef<EtcdRestore>[] = [
    {accessorKey: 'name', header: 'Name'},
    {id: 'phase', header: 'Phase', accessorFn: ({status}) => status?.phase},
    {id: 'clusterName', header: 'Cluster Name', accessorFn: ({spec}) => clusterName(spec?.clusterId)},
    {id: 'clusterId', header: 'Cluster ID', accessorFn: ({spec}) => spec?.clusterId},
    {id: 'backupName', header: 'Backup Name', accessorFn: ({spec}) => spec?.backupName},
    {id: 'destination', header: 'Destination', accessorFn: ({spec}) => spec?.destination},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: restore}}) =>
        restore.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <RowAction
            id={`km-delete-restore-${restore.name}`}
            label="Delete Restore Object"
            icon={<Trash2 />}
            allowed={can('backups', 'delete')}
            onClick={() => setDeleting(restore)}
          />
        ),
    },
  ];

  return (
    <>
      <ListPage
        title="Restores"
        data={restores.data ?? []}
        columns={columns}
        getRowId={restore => restore.name ?? ''}
        loading={restores.isPending}
        error={restores.data ? undefined : restores.error}
        onRetry={() => void restores.refetch()}
        emptyMessage="No restores available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {deleting && (
        <DeleteDialog
          title="Delete Restore Object"
          description={
            <>
              Delete <b>{deleting.name}</b> restore object permanently?
            </>
          }
          onDelete={() =>
            deleteEtcdRestore({
              path: {project_id: projectId, cluster_id: deleting.spec!.clusterId!, er_name: deleting.name!},
              throwOnError: true,
            })
          }
          success={`Deleting the ${deleting.name} restore object`}
          invalidate={[restoresKey(projectId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}
