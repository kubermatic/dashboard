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

import {Button, Menu, MenuContent, MenuSeparator, MenuTrigger} from '@kubermatic/ui-kit';
import {Plus} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router';
import {POLL} from '@/api/query';
import {MenuAction} from '@/components/action-button';
import {useClusterTemplates} from '@/data/cluster-templates';
import {useAdminSettings} from '@/data/settings';
import {AddAutomaticBackupDialog, AddSnapshotDialog} from '@/features/backups/dialogs';
import {ClusterFromTemplateDialog} from '@/features/cluster-templates/instance-dialog';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';

/** Creates clusters and backups without going to their pages first. */
export function CreateMenu({projectId}: {projectId: string}): ReactNode {
  const settings = useAdminSettings();
  const can = usePermission(projectId);
  const mayCreate = can('clusters', 'create');
  const mayBackUp = can('backups', 'create');
  const hasTemplates = !!useClusterTemplates(projectId, POLL.overview).data?.length;
  const navigate = useNavigate();
  const [open, setOpen] = useState<'from-template' | 'backup' | 'snapshot'>();
  const dialog = {projectId, onClose: () => setOpen(undefined)};
  const openWizard = (mode: string): void => void navigate(`/projects/${projectId}/wizard`, {state: {mode}});

  return (
    <>
      <Menu>
        <MenuTrigger render={<Button />}>
          <Plus />
          Create Resource
        </MenuTrigger>
        <MenuContent align="end">
          <MenuAction label="Cluster" allowed={mayCreate} onClick={() => openWizard('create-user-cluster')} />
          <MenuAction
            label="Cluster from Template"
            allowed={mayCreate && hasTemplates}
            reason={mayCreate ? 'No cluster templates available' : NO_PERMISSION}
            onClick={() => setOpen('from-template')}
          />
          {settings.enableExternalClusterImport && (
            <MenuAction
              label="External Cluster"
              allowed={mayCreate}
              onClick={() => void navigate(`/projects/${projectId}/external-cluster-wizard`)}
            />
          )}
          <MenuSeparator />
          <MenuAction
            label="Cluster Template"
            allowed={mayCreate}
            onClick={() => openWizard('create-cluster-template')}
          />
          {settings.enableEtcdBackup && (
            <>
              <MenuSeparator />
              <MenuAction label="Automatic Backup" allowed={mayBackUp} onClick={() => setOpen('backup')} />
              <MenuAction label="Snapshot" allowed={mayBackUp} onClick={() => setOpen('snapshot')} />
            </>
          )}
        </MenuContent>
      </Menu>
      {open === 'from-template' && <ClusterFromTemplateDialog {...dialog} />}
      {open === 'backup' && <AddAutomaticBackupDialog {...dialog} />}
      {open === 'snapshot' && <AddSnapshotDialog {...dialog} />}
    </>
  );
}
