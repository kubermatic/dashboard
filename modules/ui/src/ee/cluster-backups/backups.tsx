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

import {ArchiveRestore, Download, FolderInput, Plus, Upload} from '@kubermatic/ui-kit/icons';
import {useMutation} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {postBackupDownloadUrl, type Cluster} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {useProjectId} from '@/data/projects';
import {usePermission} from '@/lib/permissions';
import {CreateDialog} from './create-dialog';
import {isDone, storageLocationName, type ClusterBackup} from './data';
import {ImportDialog} from './import-dialog';
import {CreateAction, ResourceList, SelectorLabels} from './resource-list';
import {RestoreDialog} from './restore-dialog';
import {UploadDialog} from './upload-dialog';

type OpenDialog =
  {name: 'upload'} | {name: 'import' | 'create'; cluster: Cluster} | {name: 'restore'; backup: ClusterBackup};

export function ClusterBackupsPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const mayCreate = can('clusterbackups', 'create');
  const [dialog, setDialog] = useState<OpenDialog>();
  const close = (): void => setDialog(undefined);

  const download = useMutation({
    mutationFn: async ({name, spec}: ClusterBackup) => {
      const path = {project_id: projectId, cluster_id: spec.clusterid!, cluster_backup: name};
      return (await postBackupDownloadUrl({path, throwOnError: true})).data?.downloadURL;
    },
    onSuccess: url => url && window.open(url, '_blank', 'noopener,noreferrer'),
  });

  return (
    <>
      <ResourceList<ClusterBackup>
        kind="clusterbackup"
        columns={cluster => [
          {
            id: 'labels',
            header: 'Labels',
            enableSorting: false,
            cell: ({row}) => <SelectorLabels selector={row.original.spec.labelSelector} />,
          },
          {id: 'cluster', header: 'Cluster ID', accessorFn: ({spec}) => spec.clusterid},
          {id: 'destination', header: 'Destination', accessorFn: () => storageLocationName(cluster)},
          // Whether the backup was created through KKP or uploaded.
          {
            id: 'source',
            header: 'Source',
            accessorFn: ({spec}) =>
              spec.labels?.['system/backup-origin'] === 'kkp-controllers' ? 'Internal' : 'External',
          },
          {id: 'ttl', header: 'TTL', accessorFn: ({spec}) => spec.ttl},
        ]}
        actions={cluster => (
          <>
            <CreateAction label="Upload Backups" icon={<Upload />} onClick={() => setDialog({name: 'upload'})} />
            {cluster && (
              <>
                <CreateAction
                  label="Import External Backups"
                  icon={<FolderInput />}
                  onClick={() => setDialog({name: 'import', cluster})}
                />
                <CreateAction
                  label="Create Cluster Backup"
                  icon={<Plus />}
                  onClick={() => setDialog({name: 'create', cluster})}
                />
              </>
            )}
          </>
        )}
        rowActions={backup => (
          <>
            <RowAction
              label="Restore Backup"
              icon={<ArchiveRestore />}
              allowed={mayCreate && isDone(backup)}
              reason={mayCreate ? 'Restore is only available for completed backups' : undefined}
              onClick={() => setDialog({name: 'restore', backup})}
            />
            <RowAction
              label="Download Backup"
              icon={<Download />}
              allowed={mayCreate && isDone(backup) && !download.isPending}
              reason={mayCreate ? 'Download is only available for completed backups' : undefined}
              onClick={() => download.mutate(backup)}
            />
          </>
        )}
      />
      {dialog?.name === 'upload' && <UploadDialog projectId={projectId} onClose={close} />}
      {dialog?.name === 'import' && <ImportDialog projectId={projectId} cluster={dialog.cluster} onClose={close} />}
      {dialog?.name === 'create' && (
        <CreateDialog type="Backup" projectId={projectId} cluster={dialog.cluster} onClose={close} />
      )}
      {dialog?.name === 'restore' && (
        <RestoreDialog
          projectId={projectId}
          clusterId={dialog.backup.spec.clusterid ?? ''}
          backup={dialog.backup}
          onClose={close}
        />
      )}
    </>
  );
}
