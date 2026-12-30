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

import {ListPage, Spinner, Tooltip, type ColumnDef} from '@kubermatic/ui-kit';
import {CopyPlus, Pencil, Plus, Trash2, TriangleAlert} from '@kubermatic/ui-kit/icons';
import {useEffect, useState, type ReactNode} from 'react';
import {useLocation, useNavigate} from 'react-router';
import {deleteClusterTemplate, type ClusterTemplate} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {clusterTemplatesKey, useClusterTemplates} from '@/data/cluster-templates';
import {useDatacenters} from '@/data/datacenters';
import {useMe, useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {getProvider, providerName} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {ClusterFromTemplateDialog} from './instance-dialog';

const ANEXIA_DEPRECATED =
  'Anexia has been deprecated in KKP 2.30 and is planned to be removed. Please plan your migration to a supported provider to ensure continued service.';

export function ClusterTemplatesPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const me = useMe();
  const navigate = useNavigate();
  const {itemsPerPage} = useUserSettings();
  const templates = useClusterTemplates(projectId);
  const {data: datacenters} = useDatacenters();
  const [creating, setCreating] = useCreatingFrom();
  const [deleting, setDeleting] = useState<ClusterTemplate>();

  const canCreateCluster = can('clustertemplates', 'view') && can('clusters', 'create');
  const canModify = ({scope, user}: ClusterTemplate, permission: 'edit' | 'delete'): boolean => {
    switch (scope) {
      case 'global':
        return !!me?.isAdmin;
      case 'user':
        return !!me && (!!me.isAdmin || me.email === user);
      case 'project':
        return can('clustertemplates', permission);
      default:
        return false;
    }
  };
  const region = ({cluster}: ClusterTemplate): string => {
    const spec = datacenters?.find(({metadata}) => metadata?.name === cluster?.spec?.cloud?.dc)?.spec;
    return spec ? `${spec.country} (${spec.location})` : '–';
  };

  const columns: ColumnDef<ClusterTemplate>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'scope', header: 'Scope', cell: ({row}) => <span className="capitalize">{row.original.scope}</span>},
    {
      id: 'provider',
      header: 'Provider',
      accessorFn: ({cluster}) => providerName(getProvider(cluster ?? {})),
      cell: ({row: {original: template}}) => (
        <span className="flex items-center gap-2">
          <ProviderLogo provider={getProvider(template.cluster ?? {})} />
          {getProvider(template.cluster ?? {}) === 'anexia' && (
            <Tooltip content={ANEXIA_DEPRECATED}>
              <TriangleAlert role="img" aria-label="Deprecated" className="size-4 text-warning" />
            </Tooltip>
          )}
        </span>
      ),
    },
    {id: 'region', header: 'Region', accessorFn: region},
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: template}}) =>
        template.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <div className="flex justify-end gap-1">
            <RowAction
              label="Edit Cluster Template"
              icon={<Pencil />}
              allowed={canModify(template, 'edit')}
              onClick={() =>
                void navigate(
                  `/projects/${projectId}/wizard?${new URLSearchParams({clusterTemplateID: template.id!})}`,
                  {
                    state: {mode: 'edit-cluster-template'},
                  },
                )
              }
            />
            <RowAction
              id={`km-template-instance-${template.name}`}
              label="Create Cluster from Template"
              icon={<CopyPlus />}
              allowed={canCreateCluster}
              onClick={() => setCreating(template.id)}
            />
            <RowAction
              label="Delete Cluster Template"
              icon={<Trash2 />}
              allowed={canModify(template, 'delete')}
              onClick={() => setDeleting(template)}
            />
          </div>
        ),
    },
  ];

  const source = templates.data?.find(({id}) => id === creating);
  return (
    <>
      <ListPage
        title="Cluster Templates"
        actions={
          <PageAction
            label="Create Cluster Template"
            icon={<Plus />}
            allowed={can('clustertemplates', 'create')}
            onClick={() => void navigate(`/projects/${projectId}/wizard`, {state: {mode: 'create-cluster-template'}})}
          />
        }
        data={templates.data ?? []}
        columns={columns}
        getRowId={template => template.id ?? ''}
        loading={templates.isPending}
        error={templates.data ? undefined : templates.error}
        onRetry={() => void templates.refetch()}
        emptyMessage="No cluster templates available."
        enableSearch
        searchPlaceholder="Search cluster templates"
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {source && (
        <ClusterFromTemplateDialog projectId={projectId} template={source} onClose={() => setCreating(undefined)} />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Cluster Template"
          description={
            <>
              Delete <b>{deleting.name}</b> cluster template permanently? The clusters created using this template will
              not be deleted.
            </>
          }
          onDelete={() =>
            deleteClusterTemplate({path: {project_id: projectId, template_id: deleting.id!}, throwOnError: true})
          }
          success={`Deleting the ${deleting.name} cluster template`}
          invalidate={[clusterTemplatesKey(projectId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

/** The ID of the template to create clusters from. The wizard passes it on with "Save Template and Create Cluster". */
function useCreatingFrom(): [string | undefined, (id?: string) => void] {
  const navigate = useNavigate();
  const requested = (useLocation().state as {createClusterFromTemplateID?: string} | null)?.createClusterFromTemplateID;
  const [creating, setCreating] = useState(requested);
  // Going back to this page must not open the dialog again.
  useEffect(() => {
    if (requested) {
      void navigate('.', {replace: true, state: null});
    }
  }, [requested, navigate]);
  return [creating, setCreating];
}
