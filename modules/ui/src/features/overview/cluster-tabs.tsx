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
  Button,
  Section,
  Spinner,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsPanel,
  TabsTab,
} from '@kubermatic/ui-kit';
import {ScrollTabsList} from '@/components/scroll-tabs-list';
import type {UseQueryResult} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Link} from 'react-router';
import type {ExternalCluster, ProjectClusterList} from '@/api/generated';
import {ProviderLogo} from '@/components/logos';
import {useClusterStates, type ClusterState} from '@/data/clusters';
import {useAdminSettings} from '@/data/settings';
import {
  canOpenExternalCluster,
  clusterStatus,
  externalClusterStatus,
  getExternalProvider,
  type Status,
} from '@/lib/clusters';
import {useTab} from '@/lib/tab';

const MAX_ROWS = 10;

function top<T extends {name?: string}>(items: T[] = []): T[] {
  return [...items].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')).slice(0, MAX_ROWS);
}

interface ClusterTabsProps {
  projectId: string;
  clusters: UseQueryResult<ProjectClusterList>;
  external: UseQueryResult<ExternalCluster[]>;
}

/** The first clusters of every kind, with a link to the complete list. */
export function ClusterTabs({projectId, clusters, external}: ClusterTabsProps): ReactNode {
  const {enableExternalClusterImport} = useAdminSettings();
  const tab = useTab(['clusters', ...(enableExternalClusterImport ? ['external', 'kubeone'] : [])]);
  const base = `/projects/${projectId}`;
  const shown = top(clusters.data?.clusters);
  const states = useClusterStates(projectId, shown);
  const isKubeOne = (cluster: ExternalCluster): boolean => getExternalProvider(cluster) === 'kubeOne';

  const externalRow =
    (page: string) =>
    (cluster: ExternalCluster): Row => ({
      id: cluster.id ?? '',
      name: cluster.name,
      status: externalClusterStatus(cluster),
      detail: cluster.status?.statusMessage,
      link: canOpenExternalCluster(cluster) ? `${base}/clusters/${page}/${cluster.id}` : undefined,
      last: (
        <ProviderLogo
          provider={isKubeOne(cluster) ? cluster.cloud?.kubeOne?.providerName : getExternalProvider(cluster)}
        />
      ),
    });

  return (
    <Section className="min-w-0">
      <Tabs {...tab}>
        <ScrollTabsList>
          <TabsTab value="clusters">Clusters</TabsTab>
          {enableExternalClusterImport && (
            <>
              <TabsTab value="external">External Clusters</TabsTab>
              <TabsTab value="kubeone">KubeOne Clusters</TabsTab>
            </>
          )}
        </ScrollTabsList>
        <TabsPanel value="clusters" className="pt-4">
          {clusters.data?.errorMessage && (
            <Alert tone="warning" className="mb-4">
              {clusters.data.errorMessage}
            </Alert>
          )}
          <ClusterTable
            query={clusters}
            lastColumn="Machines"
            rows={shown.map((cluster, i) => ({
              id: cluster.id ?? '',
              name: cluster.name,
              status: clusterStatus(cluster, states[i]?.health),
              link: `${base}/clusters/${cluster.id}`,
              last: <Machines machines={states[i]?.machines} />,
            }))}
            all={{label: 'Show All Clusters', to: `${base}/clusters`}}
          />
        </TabsPanel>
        <TabsPanel value="external" className="pt-4">
          <ClusterTable
            query={external}
            lastColumn="Provider"
            rows={top(external.data?.filter(cluster => !isKubeOne(cluster))).map(externalRow('externalclusters'))}
            all={{label: 'Show All External Clusters', to: `${base}/externalclusters`}}
          />
        </TabsPanel>
        <TabsPanel value="kubeone" className="pt-4">
          <ClusterTable
            query={external}
            lastColumn="Provider"
            rows={top(external.data?.filter(isKubeOne)).map(externalRow('kubeoneclusters'))}
            all={{label: 'Show All KubeOne Clusters', to: `${base}/kubeoneclusters`}}
          />
        </TabsPanel>
      </Tabs>
    </Section>
  );
}

export function Machines({machines}: Pick<ClusterState, 'machines'>): ReactNode {
  if (!machines) {
    return '–';
  }
  const {replicas, availableReplicas, updatedReplicas} = machines;
  const done = replicas === availableReplicas && availableReplicas === updatedReplicas;
  return (
    <span title="Number of ready nodes / Total number of machines">
      {availableReplicas} / {replicas}
      {!done && <span className="text-muted-foreground"> (updating)</span>}
    </span>
  );
}

interface Row {
  id: string;
  name?: string;
  status: Status;
  detail?: string;
  link?: string;
  last: ReactNode;
}

interface ClusterTableProps {
  query: Pick<UseQueryResult, 'isPending' | 'error' | 'data'>;
  rows: Row[];
  lastColumn: string;
  all: {label: string; to: string};
}

function ClusterTable({query, rows, lastColumn, all}: ClusterTableProps): ReactNode {
  return (
    <div className="flex flex-col gap-4">
      {query.isPending ? (
        <Spinner label="Loading clusters" />
      ) : query.error && !query.data ? (
        <Alert tone="error">{query.error.message}</Alert>
      ) : rows.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">No clusters available.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>{lastColumn}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(row => (
              <TableRow key={row.id}>
                <TableCell title={`Cluster ID: ${row.id}`}>
                  {row.link ? (
                    <Link to={row.link} className="font-medium hover:underline">
                      {row.name}
                    </Link>
                  ) : (
                    <span title="Cluster cannot be accessed">{row.name}</span>
                  )}
                </TableCell>
                <TableCell title={row.detail}>
                  <StatusBadge tone={row.status.tone}>{row.status.text}</StatusBadge>
                </TableCell>
                <TableCell>{row.last}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Button variant="outline" size="sm" className="self-end" nativeButton={false} render={<Link to={all.to} />}>
        {all.label}
      </Button>
    </div>
  );
}
