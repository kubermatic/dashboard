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
  Alert,
  DataTable,
  Page,
  PageContent,
  PageHeader,
  Spinner,
  StatusBadge,
  Tooltip,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {CircleX, CopyPlus, Plus, Trash2, TriangleAlert} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {Cluster} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useAppConfig} from '@/config/config';
import {useRestores} from '@/data/backups';
import {useClusterTemplates} from '@/data/cluster-templates';
import {useClusters, useClusterStates} from '@/data/clusters';
import {useDatacenters} from '@/data/datacenters';
import {useMe, useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {ClusterFromTemplateDialog} from '@/features/cluster-templates/instance-dialog';
import {Machines} from '@/features/overview/cluster-tabs';
import {clusterStatus, deprecation, getProvider, providerName} from '@/lib/clusters';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {compareVersions, endOfLife} from '@/lib/versions';
import {DeleteClusterDialog} from '../delete-dialog';

const RESTORING = 'Access to this cluster is disabled due to pending restore process';

export function ClustersPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const mayCreate = can('clusters', 'create');
  const isAdmin = !!useMe()?.isAdmin;
  const navigate = useNavigate();
  const {itemsPerPage} = useUserSettings();
  const {end_of_life: supportEnds} = useAppConfig().config;
  const {data: datacenters} = useDatacenters();
  const templates = useClusterTemplates(projectId);
  const list = useClusters(projectId);
  const clusters = list.data?.clusters ?? [];
  const states = useClusterStates(projectId, clusters, POLL.normal);
  const isRestoring = useRestoring(projectId);
  const [fromTemplate, setFromTemplate] = useState(false);
  const [deleting, setDeleting] = useState<Cluster>();

  const stateOf = (cluster: Cluster) => states[clusters.indexOf(cluster)];
  const urlOf = ({id}: Cluster): string => `/projects/${projectId}/clusters/${id}`;
  const region = ({spec}: Cluster): string => {
    const datacenter = datacenters?.find(({metadata}) => metadata?.name === spec?.cloud?.dc)?.spec;
    return datacenter ? `${datacenter.country} (${datacenter.location})` : '–';
  };

  const columns: ColumnDef<Cluster>[] = [
    {
      id: 'name',
      header: 'Name',
      // The search looks at the labels too.
      accessorFn: ({name, labels = {}}) => [name, ...Object.entries(labels).flat()].join(' '),
      sortFn: (a, b) => (a.original.name ?? '').localeCompare(b.original.name ?? ''),
      cell: ({row: {original: cluster}}) => (
        <span id={`km-clusters-${cluster.name}`} title={`Cluster ID: ${cluster.id}`}>
          {isRestoring(cluster) ? (
            <span className="font-medium">{cluster.name}</span>
          ) : (
            <Link
              to={urlOf(cluster)}
              className="font-medium hover:underline"
              onClick={event => event.stopPropagation()}
            >
              {cluster.name}
            </Link>
          )}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: cluster => clusterStatus(cluster, stateOf(cluster)?.health).text,
      cell: ({row: {original: cluster}}) => {
        if (isRestoring(cluster)) {
          return (
            <Tooltip content={RESTORING}>
              <StatusBadge tone="pending">Restoring</StatusBadge>
            </Tooltip>
          );
        }
        const {tone, text} = clusterStatus(cluster, stateOf(cluster)?.health);
        return <StatusBadge tone={tone}>{text}</StatusBadge>;
      },
    },
    {
      id: 'provider',
      header: 'Provider',
      accessorFn: cluster => providerName(getProvider(cluster)),
      cell: ({row}) => {
        const provider = getProvider(row.original);
        return (
          <WithNotice text={<ProviderLogo provider={provider} />} notice={deprecation(provider)} label="Deprecated" />
        );
      },
    },
    {
      id: 'version',
      header: 'Version',
      accessorFn: versionOf,
      sortFn: (a, b) => compareVersions(versionOf(a.original), versionOf(b.original)),
      cell: ({row}) => {
        const version = versionOf(row.original);
        const end = endOfLife(version, supportEnds);
        return <WithNotice text={`v${version}`} notice={end?.text} label="End of Life" severe={end?.passed} />;
      },
    },
    {id: 'region', header: 'Region', accessorFn: region},
    {
      id: 'machines',
      header: 'Machines',
      enableSorting: false,
      cell: ({row: {original: cluster}}) => <Machines machines={stateOf(cluster)?.machines} />,
    },
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: cluster}}) => (
        <div className="flex justify-end">
          {cluster.deletionTimestamp ? (
            <Spinner label="Deleting" />
          ) : (
            <RowAction
              id={`km-delete-cluster-${cluster.name}`}
              label="Delete Cluster"
              icon={<Trash2 />}
              allowed={can('clusters', 'delete') && !isRestoring(cluster)}
              reason={can('clusters', 'delete') ? RESTORING : NO_PERMISSION}
              onClick={() => setDeleting(cluster)}
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Clusters"
        actions={
          <>
            <PageAction
              label="Create Clusters From Template"
              icon={<CopyPlus />}
              secondary
              allowed={mayCreate && !!templates.data?.length}
              reason={mayCreate ? 'No cluster templates available' : NO_PERMISSION}
              onClick={() => setFromTemplate(true)}
            />
            <PageAction
              id="km-add-cluster-top-btn"
              label="Create Cluster"
              icon={<Plus />}
              allowed={mayCreate}
              onClick={() => void navigate(`/projects/${projectId}/wizard`, {state: {mode: 'create-user-cluster'}})}
            />
          </>
        }
      />
      <PageContent className="flex flex-col gap-6">
        {list.data?.errorMessage && (
          <Alert tone="warning">
            {list.data.errorMessage}{' '}
            {isAdmin && (
              <Link to="/settings/seeds" className="underline">
                Check Seed Configuration
              </Link>
            )}
          </Alert>
        )}
        <DataTable
          caption="Clusters"
          data={clusters}
          columns={columns}
          getRowId={cluster => cluster.id ?? ''}
          loading={list.isPending}
          error={list.data ? undefined : list.error}
          onRetry={() => void list.refetch()}
          emptyMessage="No clusters available."
          enableSearch
          searchPlaceholder="Search clusters"
          initialSorting={[{id: 'name', desc: false}]}
          pageSize={itemsPerPage}
          onRowClick={cluster => !isRestoring(cluster) && void navigate(urlOf(cluster))}
        />
        {edition.ProjectQuota && <edition.ProjectQuota projectId={projectId} />}
      </PageContent>
      {fromTemplate && <ClusterFromTemplateDialog projectId={projectId} onClose={() => setFromTemplate(false)} />}
      {deleting && (
        <DeleteClusterDialog projectId={projectId} cluster={deleting} onClose={() => setDeleting(undefined)} />
      )}
    </Page>
  );
}

// The generated type of a version is an object, but the API sends a string.
const versionOf = ({spec}: Cluster): string => (spec?.version as string | undefined) ?? '';

/** Whether an etcd backup is being restored into a cluster. */
function useRestoring(projectId: string): (cluster: Cluster) => boolean {
  const {data} = useRestores(projectId, !!useAdminSettings().enableEtcdBackup);
  return ({id}) =>
    !!data?.some(({spec, status}) => spec?.clusterId === id && /^(Started|StsRebuilding)$/.test(status?.phase ?? ''));
}

function WithNotice(props: {text: ReactNode; notice?: string; label: string; severe?: boolean}): ReactNode {
  const {text, notice, label, severe} = props;
  return (
    <span className="flex items-center gap-2">
      {text}
      {notice && (
        <Tooltip content={notice}>
          {severe ? (
            <CircleX role="img" aria-label={label} className="size-4 text-destructive" />
          ) : (
            <TriangleAlert role="img" aria-label={label} className="size-4 text-warning" />
          )}
        </Tooltip>
      )}
    </span>
  );
}
