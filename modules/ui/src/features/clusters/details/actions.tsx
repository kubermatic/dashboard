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
import {Download, EllipsisVertical, ExternalLink, Terminal} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router';
import type {Cluster, ClusterHealth} from '@/api/generated';
import {MenuAction, PageAction} from '@/components/action-button';
import {useFeatureGates} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {getProvider} from '@/lib/clusters';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {DeleteClusterDialog} from '../delete-dialog';
import {EditClusterDialog} from './edit/edit-dialog';
import {dashboardUrl, KubeconfigDialog, kubeconfigUrl, openInNewTab} from './kubeconfig';
import {ProviderSettingsDialog} from './provider-settings-dialog';
import {RevokeTokenDialog} from './revoke-token-dialog';
import {ClusterSshKeysDialog} from './ssh-keys-dialog';

const DELETING = 'Cluster is being deleted';
const NOT_RUNNING = 'The cluster is not running.';

type Open = 'download' | 'share' | 'edit' | 'provider' | 'ssh-keys' | 'token' | 'delete';

interface ActionsProps {
  projectId: string;
  cluster: Cluster;
  health?: ClusterHealth;
  running: boolean;
  hasRunningMachine: boolean;
  onOpenTerminal: () => void;
}

/** The buttons and the menu in the header of the page. */
export function Actions(props: ActionsProps): ReactNode {
  const {projectId, cluster, health, running, hasRunningMachine, onOpenTerminal} = props;
  const {id = '', spec} = cluster;
  const deleting = !!cluster.deletionTimestamp;
  const settings = useAdminSettings();
  const {enableOIDCKubeconfig: hasOidc} = settings;
  const sshKeysEnabled = !useFeatureGates().data?.disableUserSSHKey && !!spec?.enableUserSSHKeyAgent;
  const can = usePermission(projectId);
  const canEdit = can('clusters', 'edit');
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>();
  const dialog = {projectId, cluster, onClose: () => setOpen(undefined)};

  const provider = getProvider(cluster);
  const hasTerminal = settings.webTerminalOptions ? settings.webTerminalOptions.enabled : settings.enableWebTerminal;
  const dashboardReady = !!spec?.kubernetesDashboard?.enabled && health?.kubernetesDashboard === 'HealthStatusUp';
  const dashboardReason = spec?.kubernetesDashboard?.enabled
    ? 'Kubernetes Dashboard is not running'
    : 'Kubernetes Dashboard is disabled';
  const editReason = canEdit ? NOT_RUNNING : NO_PERMISSION;

  return (
    <>
      <PageAction
        label="Get Kubeconfig"
        icon={<Download />}
        secondary
        allowed={!deleting}
        reason={DELETING}
        onClick={() => (hasOidc ? setOpen('download') : openInNewTab(kubeconfigUrl(projectId, id)))}
      />
      {settings.enableDashboard && (
        <PageAction
          id="km-open-kubernetes-dashboard-btn"
          label="Open Dashboard"
          icon={<ExternalLink />}
          secondary
          allowed={dashboardReady && !deleting}
          reason={deleting ? DELETING : dashboardReason}
          onClick={() => openInNewTab(dashboardUrl(projectId, id))}
        />
      )}
      {hasOidc && hasTerminal && (
        <PageAction
          label="Web Terminal"
          icon={<Terminal />}
          secondary
          allowed={hasRunningMachine && !deleting}
          reason={deleting ? DELETING : 'At least one machine should be running to enable Web Terminal'}
          onClick={onOpenTerminal}
        />
      )}
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              className="provider-menu-btn"
              aria-label="More actions"
              disabled={deleting}
            />
          }
        >
          <EllipsisVertical />
        </MenuTrigger>
        <MenuContent align="end" className="km-provider-edit-settings">
          <MenuAction
            label="Edit Cluster"
            allowed={running && canEdit}
            reason={editReason}
            onClick={() => setOpen('edit')}
          />
          {provider !== 'bringyourown' && provider !== 'edge' && (
            <MenuAction
              label="Edit Provider"
              allowed={running && canEdit}
              reason={editReason}
              onClick={() => setOpen('provider')}
            />
          )}
          {sshKeysEnabled && (
            <MenuAction
              label="Manage SSH keys"
              allowed={can('sshkeys', 'delete')}
              onClick={() => setOpen('ssh-keys')}
            />
          )}
          <MenuAction label="Revoke Token" allowed={canEdit} onClick={() => setOpen('token')} />
          {hasOidc && settings.enableShareCluster && (
            <MenuAction id="km-share-kubeconfig-btn" label="Share Cluster" allowed onClick={() => setOpen('share')} />
          )}
          <MenuSeparator />
          <MenuAction
            id="km-delete-cluster-btn"
            label="Delete Cluster"
            destructive
            allowed={can('clusters', 'delete')}
            onClick={() => setOpen('delete')}
          />
        </MenuContent>
      </Menu>
      {open === 'download' && <KubeconfigDialog {...dialog} />}
      {open === 'share' && <KubeconfigDialog {...dialog} share />}
      {open === 'edit' && <EditClusterDialog {...dialog} />}
      {open === 'provider' && <ProviderSettingsDialog {...dialog} />}
      {open === 'ssh-keys' && <ClusterSshKeysDialog {...dialog} />}
      {open === 'token' && <RevokeTokenDialog {...dialog} />}
      {open === 'delete' && (
        <DeleteClusterDialog {...dialog} onDeleted={() => void navigate(`/projects/${projectId}/clusters`)} />
      )}
    </>
  );
}
