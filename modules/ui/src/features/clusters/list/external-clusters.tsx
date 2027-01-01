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

import {Badge, ListPage, Spinner, type ColumnDef} from '@kubermatic/ui-kit';
import {Import, Plus, Trash2, Unplug} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {ExternalCluster} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useExternalClusters} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {canOpenExternalCluster, getExternalProvider, providerName} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {clusterPage, isDeleted, isImported} from '../external/data';
import {DeleteClusterDialog, DisconnectDialog} from '../external/dialogs';
import {ImportDialog} from '../external/import-dialog';
import {ExternalStatus} from '../external/status';

const region = ({cloud}: ExternalCluster): string =>
  cloud?.eks?.region ?? cloud?.aks?.location ?? cloud?.gke?.zone ?? '';

export function ExternalClustersPage(): ReactNode {
  const projectId = useProjectId();
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const [importing, setImporting] = useState(false);
  const [disconnecting, setDisconnecting] = useState<ExternalCluster>();
  const [deleting, setDeleting] = useState<ExternalCluster>();
  const clusters = useExternalClusters(projectId, true);

  const columns: ColumnDef<ExternalCluster>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: cluster}}) => (
        <span id={`km-clusters-${cluster.name}`} className="flex flex-wrap items-center gap-2">
          <ClusterLink projectId={projectId} cluster={cluster} />
          {isImported(cluster) && <Badge variant="secondary">Imported</Badge>}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: cluster => cluster.status?.state,
      cell: ({row}) => <ExternalStatus cluster={row.original} />,
    },
    {
      id: 'provider',
      header: 'Provider',
      accessorFn: cluster => providerName(getExternalProvider(cluster)),
      cell: ({row}) => <ProviderLogo provider={getExternalProvider(row.original)} />,
    },
    {id: 'region', header: 'Region', accessorFn: region},
    {
      id: 'labels',
      header: 'Labels',
      enableSorting: false,
      // For the search only: "env: test" or "env".
      accessorFn: ({labels}) =>
        Object.entries(labels ?? {})
          .map(([key, value]) => `${key}: ${value}`)
          .join(' '),
      cell: ({row}) => (
        <span className="flex flex-wrap gap-1">
          {Object.entries(row.original.labels ?? {})
            // It is a badge at the name.
            .filter(([key]) => key !== 'is-imported')
            .map(([key, value]) => (
              <Badge key={key} variant="outline">
                {key}: {value}
              </Badge>
            ))}
        </span>
      ),
    },
    {
      accessorKey: 'creationTimestamp',
      header: 'Imported',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: cluster}}) =>
        cluster.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <span className="flex justify-end">
            <RowAction
              label="Disconnect Cluster"
              icon={<Unplug />}
              allowed={can('clusters', 'delete')}
              onClick={() => setDisconnecting(cluster)}
            />
            {!isImported(cluster) && !isDeleted(cluster) && (
              <RowAction
                id={`km-delete-cluster-${cluster.name}`}
                label="Delete Cluster"
                icon={<Trash2 />}
                allowed={can('clusters', 'delete')}
                onClick={() => setDeleting(cluster)}
              />
            )}
          </span>
        ),
    },
  ];

  const create = `/projects/${projectId}/external-cluster-wizard`;
  return (
    <>
      <ListPage
        title="External Clusters"
        actions={
          <>
            <PageAction
              id="km-add-external-cluster-btn"
              label="Import External Cluster"
              secondary
              icon={<Import />}
              allowed={can('clusters', 'create')}
              onClick={() => setImporting(true)}
            />
            <PageAction
              id="km-create-external-cluster-btn"
              label="Create External Cluster"
              icon={<Plus />}
              allowed={can('clusters', 'create')}
              onClick={() => void navigate(create)}
            />
          </>
        }
        data={(clusters.data ?? []).filter(cluster => getExternalProvider(cluster) !== 'kubeOne')}
        columns={columns}
        getRowId={cluster => cluster.id ?? ''}
        loading={clusters.isPending}
        error={clusters.data ? undefined : clusters.error}
        onRetry={() => void clusters.refetch()}
        enableSearch
        searchPlaceholder="Search external clusters"
        emptyMessage="No external clusters available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={cluster => canOpenExternalCluster(cluster) && void navigate(clusterPage(projectId, cluster))}
      />
      {importing && <ImportDialog projectId={projectId} onClose={() => setImporting(false)} />}
      {disconnecting && (
        <DisconnectDialog projectId={projectId} cluster={disconnecting} onClose={() => setDisconnecting(undefined)} />
      )}
      {deleting && (
        <DeleteClusterDialog projectId={projectId} cluster={deleting} onClose={() => setDeleting(undefined)} />
      )}
    </>
  );
}

/** The name of a cluster, with a link when there is something to open. */
function ClusterLink({projectId, cluster}: {projectId: string; cluster: ExternalCluster}): ReactNode {
  return canOpenExternalCluster(cluster) ? (
    <Link to={clusterPage(projectId, cluster)} className="font-medium hover:underline">
      {cluster.name}
    </Link>
  ) : (
    <span title="Cluster cannot be accessed">{cluster.name}</span>
  );
}
