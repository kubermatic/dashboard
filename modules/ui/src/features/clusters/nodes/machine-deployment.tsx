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
  Button,
  CopyButton,
  ErrorState,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  StatusBadge,
  useCopyToClipboard,
} from '@kubermatic/ui-kit';
import {Copy, Pencil, RotateCw, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation} from '@tanstack/react-query';
import {edition} from '@edition';
import type {ReactNode} from 'react';
import {Link, Navigate, useNavigate, useParams} from 'react-router';
import {getMachineDeploymentJoinScript, type Cluster, type NodeDeployment} from '@/api/generated';
import {ApiError} from '@/api/errors';
import {PageAction} from '@/components/action-button';
import {EventList} from '@/components/event-list';
import {ProviderLogo, SystemName} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useCluster} from '@/data/clusters';
import {useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {getProvider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {usePermission} from '@/lib/permissions';
import {PROVIDER_FORMS} from '../providers';
import {useDeploymentActions} from './actions';
import {
  deploymentStatus,
  replicasOf,
  useDeployment,
  useDeploymentEvents,
  useDeploymentMetrics,
  useDeploymentNodes,
} from './data';
import {OPERATING_SYSTEMS, profileOf, systemOf} from './model';
import {NodeList} from './node-list';
import {Labels, Properties, Taints, toProperties, visibleAnnotations, type Property} from './properties';

export function MachineDeploymentPage(): ReactNode {
  const projectId = useProjectId();
  const {clusterID = '', machineDeploymentID = ''} = useParams();
  const cluster = useCluster(projectId, clusterID);
  const deployment = useDeployment(projectId, clusterID, machineDeploymentID);
  const failed = [cluster, deployment].find(({error}) => error);
  const {error} = failed ?? {};

  // Also when it is deleted while the page is open.
  if (error instanceof ApiError && error.status === 404) {
    return <Navigate to={deployment.data ? `/projects/${projectId}/clusters/${clusterID}` : '/404'} replace />;
  }
  if (cluster.data && deployment.data) {
    return <Details projectId={projectId} cluster={cluster.data} deployment={deployment.data} />;
  }
  return error ? (
    <ErrorState error={error} onRetry={() => void failed?.refetch()} />
  ) : (
    <Spinner label="Loading machine deployment" className="m-auto" />
  );
}

interface DetailsProps {
  projectId: string;
  cluster: Cluster;
  deployment: NodeDeployment;
}

function Details({projectId, cluster, deployment}: DetailsProps): ReactNode {
  const {id = '', name = '', spec, deletionTimestamp} = deployment;
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const clusterUrl = `/projects/${projectId}/clusters/${cluster.id}`;
  const nodes = useDeploymentNodes(projectId, cluster.id!, id);
  const events = useDeploymentEvents(projectId, cluster.id!, id);
  const metrics = useDeploymentMetrics(projectId, cluster.id!, id);
  const [dialog, open] = useDeploymentActions({projectId, cluster, onDeleted: () => void navigate(clusterUrl)});
  const {tone, text} = deploymentStatus(deployment);

  return (
    <Page>
      <PageHeader
        back={{label: `Back to ${cluster.name}`, render: <Link to={clusterUrl} />}}
        title={name}
        status={
          <>
            <CopyButton value={name} label="Copy machine deployment name" />
            <StatusBadge tone={tone}>{text}</StatusBadge>
          </>
        }
        actions={
          <>
            {spec?.template.cloud.edge && <CopyScript projectId={projectId} clusterId={cluster.id!} id={id} />}
            {!deletionTimestamp && (
              <>
                <PageAction
                  secondary
                  label="Restart"
                  icon={<RotateCw />}
                  allowed={can('machineDeployments', 'edit')}
                  onClick={() => open('restart', deployment)}
                />
                <PageAction
                  secondary
                  label="Edit"
                  icon={<Pencil />}
                  allowed={can('machineDeployments', 'edit')}
                  onClick={() => open('edit', deployment)}
                />
                <PageAction
                  secondary
                  label="Delete"
                  icon={<Trash2 />}
                  allowed={can('machineDeployments', 'delete')}
                  onClick={() => open('delete', deployment)}
                />
              </>
            )}
          </>
        }
      />
      <PageContent>
        <Section title="Properties">
          <DeploymentProperties cluster={cluster} deployment={deployment} />
        </Section>
        {edition.ProjectQuota && <edition.ProjectQuota projectId={projectId} />}
        <Section title="Nodes">
          <NodeList
            nodes={nodes.data}
            loading={nodes.isPending}
            error={nodes.data ? undefined : nodes.error}
            onRetry={() => void nodes.refetch()}
            metrics={metrics.data}
            projectId={projectId}
            cluster={cluster}
          />
        </Section>
        <Section title="Events">
          <EventList query={events} />
        </Section>
      </PageContent>
      {dialog}
    </Page>
  );
}

function DeploymentProperties({cluster, deployment}: Pick<DetailsProps, 'cluster' | 'deployment'>): ReactNode {
  const hidden = useAdminSettings().annotations?.hiddenAnnotations;
  const {spec, annotations, labels, creationTimestamp} = deployment;
  const template = spec?.template;
  const provider = getProvider(cluster);
  const cloud = provider && template?.cloud[provider as keyof typeof template.cloud];
  const os = systemOf(template?.operatingSystem);
  const system = os && (template?.operatingSystem[os] as {distUpgradeOnBoot?: boolean; disableAutoUpdate?: boolean});
  const replicas = replicasOf(deployment);
  const items: Property[] = [
    ['kubelet Version', template?.versions?.kubelet],
    ['Replicas (available / desired)', [replicas.text, replicas.note].filter(Boolean).join('. ')],
    ['Min Replicas', spec?.minReplicas],
    ['Max Replicas', spec?.maxReplicas || undefined],
    ['Paused', spec?.paused ? 'Yes' : 'No'],
    ['Provider', <ProviderLogo key="provider" provider={provider} />],
    [
      'Operating System',
      os && (
        <SystemName key="os" system={os}>
          {OPERATING_SYSTEMS[os]}
        </SystemName>
      ),
    ],
    ['Operating System Profile', profileOf(deployment)],
    [
      os === 'flatcar' ? 'Disable auto-update' : 'Upgrade system on first boot',
      system && ((os === 'flatcar' ? system.disableAutoUpdate : system.distUpgradeOnBoot) ? 'Yes' : 'No'),
    ],
    ...toProperties(cloud && PROVIDER_FORMS[provider]?.nodes?.summary(cloud)),
    ['Created', <RelativeTime key="created" value={creationTimestamp} />],
    ['Node Labels', <Labels key="labels" values={template?.labels} empty="No assigned labels" />],
    [
      'Node Annotations',
      <Labels
        key="annotations"
        values={visibleAnnotations(template?.annotations, hidden)}
        empty="No assigned annotations"
      />,
    ],
    ['Node Taints', <Taints key="taints" taints={template?.taints} />],
    [
      'Machine Deployment Annotations',
      <Labels key="own-annotations" values={visibleAnnotations(annotations, hidden)} empty="No assigned annotations" />,
    ],
    ['Machine Deployment Labels', <Labels key="own-labels" values={labels} empty="No assigned labels" />],
  ];
  return <Properties items={items} />;
}

interface CopyScriptProps {
  projectId: string;
  clusterId: string;
  id: string;
}

/** Copies what turns a machine into a node of the cluster. */
function CopyScript({projectId, clusterId, id}: CopyScriptProps): ReactNode {
  const {copy} = useCopyToClipboard();
  const load = useMutation({
    mutationFn: async () =>
      (
        await getMachineDeploymentJoinScript({
          path: {project_id: projectId, cluster_id: clusterId, machinedeployment_id: id},
          throwOnError: true,
        })
      ).data,
    onSuccess: async script => {
      if (await copy(atob(String(script)))) {
        notify.success('Copied the script that initializes a machine and joins it to the cluster');
      } else {
        notify.error('The browser did not allow to copy the script');
      }
    },
  });
  return (
    <Button variant="outline" disabled={load.isPending} aria-busy={load.isPending} onClick={() => load.mutate()}>
      <Copy />
      Copy Script
    </Button>
  );
}
