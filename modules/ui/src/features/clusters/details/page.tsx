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
  CopyButton,
  ErrorState,
  Page,
  PageContent,
  PageHeader,
  Spinner,
  StatusBadge,
  Tabs,
  TabsPanel,
  TabsTab,
} from '@kubermatic/ui-kit';
import {edition} from '@edition';
import {Suspense, useState, type ReactNode} from 'react';
import {Link, Navigate, useParams} from 'react-router';
import type {Cluster} from '@/api/generated';
import {ApiError} from '@/api/errors';
import {POLL} from '@/api/query';
import {EventList} from '@/components/event-list';
import {ScrollTabsList} from '@/components/scroll-tabs-list';
import {useCluster, useClusterStates} from '@/data/clusters';
import {useDatacenter, useSeedSettings} from '@/data/datacenters';
import {useProjectId} from '@/data/projects';
import {clusterStatus, deprecation, getProvider, isHealthy} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {useTab} from '@/lib/tab';
import {ClusterAddons} from '../addons/cluster-addons';
import {ClusterApplications} from '../applications/cluster-applications';
import {ClusterMla} from '../mla/cluster-mla';
import {ClusterMachines} from '../nodes/cluster-machines';
import {ClusterConstraints} from '../opa/cluster-constraints';
import {GatekeeperConfig} from '../opa/gatekeeper-config';
import {ClusterRbac} from '../rbac/cluster-rbac';
import {TerminalPanel} from '../terminal/terminal-panel';
import {Actions} from './actions';
import {useClusterEvents} from './data';
import {Information} from './information';
import {MachineNetworks} from './machine-networks';
import {Summary} from './summary';

export function ClusterDetailsPage(): ReactNode {
  const projectId = useProjectId();
  const {clusterID = ''} = useParams();
  const {data: cluster, error, refetch} = useCluster(projectId, clusterID);

  // Also when the cluster is gone while the page is open.
  if (error instanceof ApiError && error.status === 404) {
    return <Navigate to={cluster ? `/projects/${projectId}/clusters` : '/404'} replace />;
  }
  if (cluster) {
    return <Details key={clusterID} projectId={projectId} cluster={cluster} />;
  }
  return error ? (
    <ErrorState error={error} onRetry={() => void refetch()} />
  ) : (
    <Spinner label="Loading cluster" className="m-auto" />
  );
}

function Details({projectId, cluster}: {projectId: string; cluster: Cluster}): ReactNode {
  const {name = '', spec = {}} = cluster;
  const [terminalOpen, setTerminalOpen] = useState(false);
  const canEdit = usePermission(projectId)('clusters', 'edit');
  const [state] = useClusterStates(projectId, [cluster], POLL.normal);
  const seedSettings = useSeedSettings(useDatacenter(spec.cloud?.dc)?.spec?.seed);
  const {health, deployments} = state ?? {};
  const running = !cluster.deletionTimestamp && isHealthy(cluster, health);
  const status = clusterStatus(cluster, health);
  const notice = deprecation(getProvider(cluster));
  const parts = {projectId, cluster, health, running, canEdit};

  return (
    <Page>
      <PageHeader
        back={{label: 'Back to Clusters', render: <Link to={`/projects/${projectId}/clusters`} />}}
        title={name}
        status={
          <>
            <CopyButton value={name} label="Copy cluster name" />
            {health || cluster.deletionTimestamp ? (
              <StatusBadge tone={status.tone}>{status.text}</StatusBadge>
            ) : (
              <Spinner label="Loading status" />
            )}
          </>
        }
        actions={
          <Actions
            projectId={projectId}
            cluster={cluster}
            health={health}
            running={running}
            hasRunningMachine={
              running &&
              !!deployments?.some(
                ({deletionTimestamp, status}) => !deletionTimestamp && (status?.availableReplicas ?? 0) > 0,
              )
            }
            onOpenTerminal={() => setTerminalOpen(open => !open)}
          />
        }
      />
      <PageContent>
        {notice && <Alert tone="warning">{notice}</Alert>}
        <Summary {...parts} />
        <Information {...parts} seedSettings={seedSettings} />
        {!!spec.machineNetworks?.length && <MachineNetworks {...parts} />}
        <ClusterMachines projectId={projectId} cluster={cluster} />
        <ClusterTabs
          projectId={projectId}
          cluster={cluster}
          hasMla={
            !!seedSettings?.mla?.user_cluster_mla_enabled && !!(spec.mla?.loggingEnabled || spec.mla?.monitoringEnabled)
          }
        />
      </PageContent>
      {terminalOpen && <TerminalPanel projectId={projectId} cluster={cluster} onClose={() => setTerminalOpen(false)} />}
    </Page>
  );
}

interface ClusterTabsProps {
  projectId: string;
  cluster: Cluster;
  hasMla: boolean;
}

function ClusterTabs({projectId, cluster, hasMla}: ClusterTabsProps): ReactNode {
  const can = usePermission(projectId);
  const hasOpa = !!cluster.spec?.opaIntegration?.enabled;
  const KyvernoPolicies = cluster.spec?.kyverno?.enabled ? edition.ClusterKyvernoPolicies : undefined;
  const props = {projectId, cluster};

  const tabs: {id: string; label: string; content: ReactNode}[] = [
    {id: 'events', label: 'Events', content: <Events {...props} />},
    ...(can('rbac', 'view') ? [{id: 'rbac', label: 'RBAC', content: <ClusterRbac {...props} />}] : []),
    {id: 'addons', label: 'Addons', content: <ClusterAddons {...props} />},
    {id: 'applications', label: 'Applications', content: <ClusterApplications {...props} />},
    ...(hasOpa
      ? [
          {id: 'constraints', label: 'OPA Constraints', content: <ClusterConstraints {...props} />},
          {id: 'gatekeeper', label: 'OPA Gatekeeper Config', content: <GatekeeperConfig {...props} />},
        ]
      : []),
    ...(KyvernoPolicies ? [{id: 'kyverno', label: 'Kyverno Policies', content: <KyvernoPolicies {...props} />}] : []),
    ...(hasMla ? [{id: 'mla', label: 'Monitoring, Logging & Alerting', content: <ClusterMla {...props} />}] : []),
  ];
  const tab = useTab(tabs.map(({id}) => id));

  return (
    <Tabs {...tab} id="km-cluster-details-tab-card" className="min-w-0">
      <ScrollTabsList>
        {tabs.map(({id, label}) => (
          <TabsTab key={id} value={id}>
            {label}
          </TabsTab>
        ))}
      </ScrollTabsList>
      {tabs.map(({id, content}) => (
        <TabsPanel key={id} value={id}>
          <Suspense fallback={<Spinner label="Loading" />}>{content}</Suspense>
        </TabsPanel>
      ))}
    </Tabs>
  );
}

function Events({projectId, cluster}: {projectId: string; cluster: Cluster}): ReactNode {
  const {data, isPending} = useClusterEvents(projectId, cluster.id!);
  return <EventList events={data} loading={isPending} />;
}
