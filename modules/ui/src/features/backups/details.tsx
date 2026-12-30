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
  DataTable,
  DescriptionItem,
  DescriptionList,
  EmptyState,
  ErrorState,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {History, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate, useParams} from 'react-router';
import type {BackupStatus as BackupRun, EtcdBackupConfig} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useBackups, type BackupType} from '@/data/backups';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {usePermission} from '@/lib/permissions';
import {DeleteBackupDialog, RestoreDialog} from './dialogs';
import {BackupStatus, WithHint, useClusterName} from './list';
import {keptBackups} from './status';

/** The URL has no cluster ID, which reading a single backup needs. So the backup comes from the list. */
export function BackupDetails({type}: {type: BackupType}): ReactNode {
  const projectId = useProjectId();
  const {backupID} = useParams();
  const can = usePermission(projectId);
  const navigate = useNavigate();
  const clusterName = useClusterName(projectId);
  const backups = useBackups(projectId, {type});
  const [deleting, setDeleting] = useState(false);
  const backup = backups.data?.find(({id}) => id === backupID);

  const [listName, listUrl, deleteLabel] =
    type === 'automatic'
      ? ['Automatic Backups', `/projects/${projectId}/backups`, 'Delete Automatic Backup']
      : ['Snapshots', `/projects/${projectId}/snapshots`, 'Delete Snapshot'];
  const back = {label: `Back to ${listName}`, render: <Link to={listUrl} />};

  if (backups.isPending) {
    return <Spinner label="Loading backup" />;
  }
  if (!backups.data) {
    return <ErrorState error={backups.error} onRetry={() => void backups.refetch()} />;
  }
  if (!backup) {
    return (
      <Page>
        <PageHeader back={back} title={type === 'automatic' ? 'Automatic Backup' : 'Snapshot'} />
        <EmptyState title="Backup not found" description="It does not exist, or it was deleted." />
      </Page>
    );
  }

  const {spec} = backup;
  return (
    <Page>
      <PageHeader
        back={back}
        title={backup.name}
        status={<BackupStatus backup={backup} />}
        actions={
          <PageAction
            id={`km-delete-backup-${backup.name}`}
            label={deleteLabel}
            icon={<Trash2 />}
            allowed={!backup.deletionTimestamp && can('backups', 'delete')}
            reason={backup.deletionTimestamp ? 'This backup is being deleted.' : undefined}
            onClick={() => setDeleting(true)}
          />
        }
      />
      <PageContent>
        <Section title="Details">
          <DescriptionList>
            <DescriptionItem term="Cluster Name">{clusterName(spec?.clusterId)}</DescriptionItem>
            <DescriptionItem term="Cluster ID">{spec?.clusterId}</DescriptionItem>
            <DescriptionItem term="Destination">{spec?.destination}</DescriptionItem>
            {type === 'automatic' && (
              <>
                <DescriptionItem term="Schedule">{spec?.schedule}</DescriptionItem>
                <DescriptionItem
                  term={
                    <WithHint
                      label="Keep"
                      hint="Keep is the number of backups to keep around before deleting the oldest one. If not set, it will be controlled by the Kubermatic. Only used if Schedule is set."
                    />
                  }
                >
                  {keptBackups(backup)}
                </DescriptionItem>
              </>
            )}
          </DescriptionList>
        </Section>
        <BackupRuns projectId={projectId} backup={backup} />
      </PageContent>
      {deleting && (
        <DeleteBackupDialog
          projectId={projectId}
          type={type}
          backup={backup}
          onDeleted={() => void navigate(listUrl)}
          onClose={() => setDeleting(false)}
        />
      )}
    </Page>
  );
}

function BackupRuns({projectId, backup}: {projectId: string; backup: EtcdBackupConfig}): ReactNode {
  const canRestore = usePermission(projectId)('clusters', 'create');
  const {itemsPerPage} = useUserSettings();
  const [restoring, setRestoring] = useState<string>();

  const refusal = ({backupPhase}: BackupRun): string | undefined => {
    if (backup.deletionTimestamp) {
      return 'This backup is being deleted.';
    }
    return backupPhase === 'Completed' ? undefined : 'Only a completed backup can be restored.';
  };
  const columns: ColumnDef<BackupRun>[] = [
    {accessorKey: 'backupName', header: 'Name'},
    {accessorKey: 'backupPhase', header: 'Phase'},
    {id: 'message', header: 'Message', accessorFn: ({backupMessage}) => backupMessage || '–'},
    {
      accessorKey: 'backupFinishedTime',
      header: 'Finished',
      cell: ({row}) => <RelativeTime value={row.original.backupFinishedTime} />,
    },
    {
      accessorKey: 'scheduledTime',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.scheduledTime} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: run}}) => (
        <div className="flex justify-end">
          <RowAction
            label="Restore Cluster from Snapshot"
            icon={<History />}
            allowed={canRestore && !refusal(run)}
            reason={canRestore ? refusal(run) : undefined}
            onClick={() => setRestoring(run.backupName)}
          />
        </div>
      ),
    },
  ];

  return (
    <Section title="etcd Backups">
      <DataTable
        caption="etcd Backups"
        data={backup.status?.lastBackups ?? []}
        columns={columns}
        getRowId={run => run.backupName ?? ''}
        emptyMessage="No backups available."
        initialSorting={[{id: 'backupName', desc: false}]}
        pageSize={itemsPerPage}
      />
      {restoring && (
        <RestoreDialog
          projectId={projectId}
          clusterId={backup.spec!.clusterId!}
          backupName={restoring}
          destination={backup.spec?.destination}
          onClose={() => setRestoring(undefined)}
        />
      )}
    </Section>
  );
}
