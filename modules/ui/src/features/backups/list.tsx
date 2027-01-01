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

import {ListPage, Spinner, StatusBadge, Tooltip, type ColumnDef} from '@kubermatic/ui-kit';
import {Info, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {EtcdBackupConfig} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useBackups, type BackupType} from '@/data/backups';
import {useClusters} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {usePermission} from '@/lib/permissions';
import {AddAutomaticBackupDialog, AddSnapshotDialog, DeleteBackupDialog} from './dialogs';
import {backupStatus, keptBackups} from './status';

const TEXTS = {
  automatic: {
    title: 'Automatic Backups',
    page: 'backups',
    add: 'Add Automatic Backup',
    remove: 'Delete Automatic Backup',
    removeId: 'km-delete-backup',
    empty: 'No automatic backups available.',
  },
  snapshot: {
    title: 'Snapshots',
    page: 'snapshots',
    add: 'Add Snapshot',
    remove: 'Delete Snapshot',
    removeId: 'km-delete-snapshot',
    empty: 'No snapshots available.',
  },
} satisfies Record<BackupType, object>;

/** Shows the page only while administrators allow etcd backups. */
export function IfBackupsEnabled({children}: {children: ReactNode}): ReactNode {
  return useAdminSettings().enableEtcdBackup && children;
}

export function useClusterName(projectId: string): (clusterId?: string) => string {
  const {data} = useClusters(projectId);
  return clusterId => data?.clusters?.find(({id}) => id === clusterId)?.name ?? '–';
}

/** Automatic backups and snapshots are the same resource, with and without a schedule. */
export function BackupList({type}: {type: BackupType}): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const navigate = useNavigate();
  const {itemsPerPage} = useUserSettings();
  const clusterName = useClusterName(projectId);
  const backups = useBackups(projectId, {type});
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<EtcdBackupConfig>();
  const texts = TEXTS[type];
  const detailsUrl = ({id}: EtcdBackupConfig): string => `/projects/${projectId}/${texts.page}/${id}`;

  const scheduleColumns: ColumnDef<EtcdBackupConfig>[] = [
    {
      id: 'schedule',
      header: () => (
        <WithHint
          label="Schedule"
          hint="Schedule is a cron expression defining when to perform the backup. If not set, the backup is performed exactly once, immediately."
        />
      ),
      enableSorting: false,
      accessorFn: ({spec}) => spec?.schedule || 'Immediate',
    },
    {
      id: 'keep',
      header: () => (
        <WithHint
          label="Keep"
          hint="Keep is the total number of backups that are stored. Once the number is reached the oldest backup will be deleted to make room for the newest. If not set, it will be controlled by Kubermatic. Only used if Schedule is set."
        />
      ),
      enableSorting: false,
      accessorFn: keptBackups,
    },
  ];
  const columns: ColumnDef<EtcdBackupConfig>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: backup}}) => (
        <Link
          to={detailsUrl(backup)}
          className="font-medium hover:underline"
          onClick={event => event.stopPropagation()}
        >
          {backup.name}
        </Link>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: backup => backupStatus(backup).text,
      cell: ({row}) => <BackupStatus backup={row.original} />,
    },
    {id: 'clusterName', header: 'Cluster Name', accessorFn: ({spec}) => clusterName(spec?.clusterId)},
    {id: 'cluster', header: 'Cluster ID', accessorFn: ({spec}) => spec?.clusterId},
    {id: 'destination', header: 'Destination', accessorFn: ({spec}) => spec?.destination},
    ...(type === 'automatic' ? scheduleColumns : []),
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: backup}}) =>
        backup.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <RowAction
            id={`${texts.removeId}-${backup.name}`}
            label={texts.remove}
            icon={<Trash2 />}
            allowed={can('backups', 'delete')}
            onClick={() => setDeleting(backup)}
          />
        ),
    },
  ];

  const AddDialog = type === 'automatic' ? AddAutomaticBackupDialog : AddSnapshotDialog;
  return (
    <>
      <ListPage
        title={texts.title}
        actions={
          <PageAction
            label={texts.add}
            icon={<Plus />}
            allowed={can('backups', 'create')}
            onClick={() => setAdding(true)}
          />
        }
        data={backups.data ?? []}
        columns={columns}
        getRowId={backup => backup.id ?? ''}
        loading={backups.isPending}
        error={backups.data ? undefined : backups.error}
        onRetry={() => void backups.refetch()}
        emptyMessage={texts.empty}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={backup => void navigate(detailsUrl(backup))}
      />
      {adding && <AddDialog projectId={projectId} onClose={() => setAdding(false)} />}
      {deleting && (
        <DeleteBackupDialog
          projectId={projectId}
          type={type}
          backup={deleting}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

export function BackupStatus({backup}: {backup: EtcdBackupConfig}): ReactNode {
  const {tone, text} = backupStatus(backup);
  return <StatusBadge tone={tone}>{text}</StatusBadge>;
}

export function WithHint({label, hint}: {label: string; hint: string}): ReactNode {
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      <Tooltip content={hint}>
        <button type="button" aria-label={`About ${label}`}>
          <Info className="size-4" />
        </button>
      </Tooltip>
    </span>
  );
}
