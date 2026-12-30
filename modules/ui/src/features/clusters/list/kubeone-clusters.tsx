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
import {Import, Unplug} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {ExternalCluster} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useExternalClusters} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {getExternalProvider, providerName} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {clusterPage} from '../external/data';
import {DisconnectDialog} from '../external/dialogs';
import {ExternalStatus} from '../external/status';

const canOpen = (cluster: ExternalCluster): boolean => cluster.status?.state !== 'Error';

export function KubeOneClustersPage(): ReactNode {
  const projectId = useProjectId();
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const [disconnecting, setDisconnecting] = useState<ExternalCluster>();
  const clusters = useExternalClusters(projectId, true);

  const columns: ColumnDef<ExternalCluster>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: cluster}}) =>
        canOpen(cluster) ? (
          <Link to={clusterPage(projectId, cluster)} className="font-medium hover:underline">
            {cluster.name}
          </Link>
        ) : (
          <span title="Cluster cannot be accessed">{cluster.name}</span>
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
      accessorFn: ({cloud}) => providerName(cloud?.kubeOne?.providerName),
      cell: ({row}) => <ProviderLogo provider={row.original.cloud?.kubeOne?.providerName} />,
    },
    {id: 'version', header: 'Version', accessorFn: ({spec}) => spec?.version},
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
          <RowAction
            label="Disconnect Cluster"
            icon={<Unplug />}
            allowed={can('clusters', 'delete')}
            onClick={() => setDisconnecting(cluster)}
          />
        ),
    },
  ];

  return (
    <>
      <ListPage
        title="KubeOne Clusters"
        actions={
          <PageAction
            id="km-import-kubeone-cluster-btn"
            label="Import KubeOne Cluster"
            icon={<Import />}
            allowed={can('clusters', 'create')}
            onClick={() => void navigate(`/projects/${projectId}/kubeone-wizard`)}
          />
        }
        data={(clusters.data ?? []).filter(cluster => getExternalProvider(cluster) === 'kubeOne')}
        columns={columns}
        getRowId={cluster => cluster.id ?? ''}
        loading={clusters.isPending}
        error={clusters.data ? undefined : clusters.error}
        onRetry={() => void clusters.refetch()}
        enableSearch
        searchPlaceholder="Search KubeOne clusters"
        emptyMessage="No clusters available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={cluster => canOpen(cluster) && void navigate(clusterPage(projectId, cluster))}
      />
      {disconnecting && (
        <DisconnectDialog projectId={projectId} cluster={disconnecting} onClose={() => setDisconnecting(undefined)} />
      )}
    </>
  );
}
