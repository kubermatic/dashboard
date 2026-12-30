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

import {Alert, Badge, DataTable, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteAddonV2, type Addon, type AddonConfig, type Cluster} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useAppConfig} from '@/config/config';
import {useClusterReady} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {docsUrl} from '@/lib/docs';
import {usePermission} from '@/lib/permissions';
import {addonsKey, logoOf, useAccessibleAddons, useAddonConfigs, useAddons} from './data';
import {AddonDialog, InstallAddonDialog} from './dialogs';

const NO_PERMISSION = 'You have no permissions to edit addons in this cluster.';

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Addons of a cluster. */
export function ClusterAddons({projectId, cluster}: Props): ReactNode {
  const clusterId = cluster.id!;
  const {config, version} = useAppConfig();
  const {itemsPerPage} = useUserSettings();
  const canEdit = usePermission(projectId)('clusters', 'edit');
  const ready = useClusterReady(projectId, cluster);
  const addons = useAddons(projectId, clusterId, ready);
  const accessible = useAccessibleAddons().data ?? [];
  const configs = useAddonConfigs();
  const [installing, setInstalling] = useState(false);
  const [editing, setEditing] = useState<Addon>();
  const [deleting, setDeleting] = useState<Addon>();

  const installed = new Set(addons.data?.map(({name}) => name));
  const available = accessible.filter(name => !installed.has(name));
  const configOf = ({name}: Addon): AddonConfig | undefined => configs.data?.find(item => item.name === name);

  const blocked = (): string | undefined => {
    if (!canEdit) {
      return NO_PERMISSION;
    }
    if (!addons.data || configs.isPending) {
      return ready ? 'The addons are being loaded.' : 'The cluster is not running.';
    }
    if (accessible.length === 0) {
      return 'There are no accessible addons.';
    }
    return available.length === 0 ? 'All accessible addons are already installed.' : undefined;
  };

  const columns: ColumnDef<Addon>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: addon}}) => {
        const logo = logoOf(configOf(addon));
        return (
          <div className="flex items-center gap-2">
            {logo && <img src={logo} alt="" className="h-6 max-w-16 object-contain" />}
            {addon.name} {addon.spec?.isDefault && <Badge variant="secondary">Default</Badge>}
          </div>
        );
      },
    },
    {
      id: 'description',
      header: 'Description',
      enableSorting: false,
      accessorFn: addon => configOf(addon)?.spec?.shortDescription,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: addon}}) => {
        const common = {
          allowed: canEdit && !addon.deletionTimestamp && !configs.isPending,
          reason: !canEdit ? NO_PERMISSION : addon.deletionTimestamp ? 'Addon is being deleted' : 'Loading',
        };
        return (
          <div className="flex items-center justify-end gap-1">
            {addon.deletionTimestamp && <span className="text-muted-foreground">Deleting</span>}
            <RowAction {...common} label="Edit Addon" icon={<Pencil />} onClick={() => setEditing(addon)} />
            <RowAction {...common} label="Delete Addon" icon={<Trash2 />} onClick={() => setDeleting(addon)} />
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Addons are extensions provided by Kubermatic to expand cluster capabilities.
        {!config.branding?.hide_documentation_links && (
          <>
            {' '}
            <a
              className="underline"
              href={docsUrl('architecture/concept/kkp-concepts/addons/', version)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Learn more about addons
            </a>
          </>
        )}
      </p>
      <DataTable
        caption="Addons"
        toolbar={
          <PageAction
            label="Install Addon"
            icon={<Plus />}
            allowed={!blocked()}
            reason={blocked()}
            onClick={() => setInstalling(true)}
          />
        }
        data={addons.data ?? []}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={addons.isPending}
        error={addons.data ? undefined : addons.error}
        onRetry={() => void addons.refetch()}
        emptyMessage="No addons installed."
        enableSearch={false}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {installing && (
        <InstallAddonDialog
          projectId={projectId}
          cluster={cluster}
          names={available}
          configs={configs.data ?? []}
          onClose={() => setInstalling(false)}
        />
      )}
      {editing && (
        <AddonDialog
          projectId={projectId}
          cluster={cluster}
          name={editing.name ?? ''}
          addon={editing}
          configs={configs.data ?? []}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Addon"
          description={
            <>
              Delete <b>{deleting.name}</b> addon of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() =>
            deleteAddonV2({
              path: {project_id: projectId, cluster_id: clusterId, addon_id: deleting.id ?? ''},
              throwOnError: true,
            })
          }
          success={`Deleting the ${deleting.name} addon from the ${cluster.name} cluster`}
          invalidate={[addonsKey(projectId, clusterId)]}
          onClose={() => setDeleting(undefined)}
        >
          {deleting.spec?.isDefault && (
            <Alert tone="warning">This is a default addon. It will be automatically restored after deletion.</Alert>
          )}
        </DeleteDialog>
      )}
    </div>
  );
}
