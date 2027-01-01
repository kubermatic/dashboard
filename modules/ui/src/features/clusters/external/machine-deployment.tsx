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

import {Alert, CopyButton, ErrorState, Page, PageContent, PageHeader, Section, Spinner} from '@kubermatic/ui-kit';
import {Pencil, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, Navigate, useNavigate, useParams} from 'react-router';
import {ApiError} from '@/api/errors';
import type {ExternalCluster, ExternalClusterMachineDeployment, Node} from '@/api/generated';
import {PageAction} from '@/components/action-button';
import {EventList} from '@/components/event-list';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useProjectId} from '@/data/projects';
import {getExternalProvider} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {NodeList} from '../nodes/node-list';
import {Labels, Properties, type Property} from '../nodes/properties';
import {
  clusterPage,
  useExternalCluster,
  useExternalDeployment,
  useExternalDeploymentEvents,
  useExternalDeploymentMetrics,
  useExternalDeploymentNodes,
} from './data';
import {DeleteDeploymentDialog, UpdateDeploymentDialog} from './machine-dialogs';
import {DeploymentStatus, isOutdated, kubeletOf, OUTDATED, replicasOf} from './machines';

/** The page of a node pool, a node group, or a machine deployment of KubeOne. */
export function ExternalMachineDeploymentPage(): ReactNode {
  const projectId = useProjectId();
  const {clusterID = '', machineDeploymentID = ''} = useParams();
  const cluster = useExternalCluster(projectId, clusterID);
  const deployment = useExternalDeployment(projectId, clusterID, machineDeploymentID);
  const error = cluster.error ?? deployment.error;

  // Also when it is gone while the page is open.
  if (error instanceof ApiError && error.status === 404) {
    return <Navigate to={cluster.data ? clusterPage(projectId, cluster.data) : '/404'} replace />;
  }
  if (cluster.data && deployment.data) {
    return <Details projectId={projectId} cluster={cluster.data} deployment={deployment.data} />;
  }
  return error ? (
    <ErrorState
      error={error}
      onRetry={() => {
        void cluster.refetch();
        void deployment.refetch();
      }}
    />
  ) : (
    <Spinner label="Loading machine deployment" className="m-auto" />
  );
}

interface DetailsProps {
  projectId: string;
  cluster: ExternalCluster;
  deployment: ExternalClusterMachineDeployment;
}

function Details({projectId, cluster, deployment}: DetailsProps): ReactNode {
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const [open, setOpen] = useState<'update' | 'delete'>();
  const {id = '', name = ''} = deployment;
  const ids = [projectId, cluster.id!, id] as const;
  const nodes = useExternalDeploymentNodes(...ids);
  const events = useExternalDeploymentEvents(...ids);
  const metrics = useExternalDeploymentMetrics(...ids);
  const page = clusterPage(projectId, cluster);
  const dialog = {projectId, cluster, deployment, onClose: () => setOpen(undefined)};

  return (
    <Page>
      <PageHeader
        back={{label: 'Back to the cluster', render: <Link id="km-cluster-panel-back-button" to={page} />}}
        title={name}
        status={
          <>
            <CopyButton value={name} label="Copy name" />
            <DeploymentStatus cluster={cluster} deployment={deployment} />
          </>
        }
        actions={
          <>
            <PageAction
              label="Update Machine Deployment"
              icon={<Pencil />}
              secondary
              allowed={can('machineDeployments', 'edit')}
              onClick={() => setOpen('update')}
            />
            {getExternalProvider(cluster) !== 'kubeOne' && (
              <PageAction
                label="Delete Machine Deployment"
                icon={<Trash2 />}
                secondary
                allowed={can('machineDeployments', 'delete')}
                onClick={() => setOpen('delete')}
              />
            )}
          </>
        }
      />
      <PageContent>
        {isOutdated(cluster, deployment) && <Alert tone="warning">{OUTDATED}</Alert>}
        <Section title="Properties">
          <Properties items={propertiesOf(cluster, deployment)} />
        </Section>
        <Section title="Nodes">
          <NodeList
            nodes={nodes.data as Node[]}
            metrics={metrics.data}
            loading={nodes.isPending}
            error={nodes.data ? undefined : nodes.error}
            onRetry={() => void nodes.refetch()}
          />
        </Section>
        <Section title="Events">
          <EventList query={events} />
        </Section>
      </PageContent>
      {open === 'update' && <UpdateDeploymentDialog {...dialog} />}
      {open === 'delete' && <DeleteDeploymentDialog {...dialog} onDeleted={() => void navigate(page)} />}
    </Page>
  );
}

function propertiesOf(cluster: ExternalCluster, deployment: ExternalClusterMachineDeployment): Property[] {
  const {cloud, phase, spec, status} = deployment;
  const {autoscaling, config, management} = cloud?.gke ?? {};
  const provider = getExternalProvider(cluster);
  const yesNo = (value?: boolean): string | undefined => (value === undefined ? undefined : value ? 'Yes' : 'No');
  return [
    [
      'Cluster',
      <span key="cluster" id="km-cluster-panel-name">
        {cluster.name}
      </span>,
    ],
    ['Cluster ID', cluster.id],
    ['Control Plane Version', cluster.spec?.version],
    [
      'Provider',
      <ProviderLogo
        key="provider"
        provider={provider === 'kubeOne' ? cluster.cloud?.kubeOne?.providerName : provider}
      />,
    ],
    ['kubelet Version', kubeletOf(deployment)],
    [
      'Replicas (running / desired)',
      <>
        {replicasOf(deployment)}
        {(status?.readyReplicas ?? 0) > (spec?.replicas ?? 0) && (
          <span className="block text-xs text-muted-foreground">
            Number of available machines may be higher than number of desired machines from the template if deployment
            is updating.
          </span>
        )}
      </>,
    ],
    ['Provisioning State', phase?.aks?.provisioningState],
    ['Power State', phase?.aks?.powerState],
    ['Created', deployment.creationTimestamp && <RelativeTime value={deployment.creationTimestamp} />],
    ['Autoscaling', yesNo(autoscaling?.enabled)],
    ['Autoprovisioned', yesNo(autoscaling?.autoprovisioned)],
    ['Max Node Count', autoscaling?.maxNodeCount],
    ['Min Node Count', autoscaling?.minNodeCount],
    ['Machine Type', config?.machineType],
    ['Image Type', config?.imageType],
    ['Disk Type', config?.diskType],
    ['Disk Size (GB)', config?.diskSizeGb],
    ['Local SSD Count', config?.localSsdCount],
    ['Labels', config?.labels && <Labels values={config.labels} />],
    ['Auto-Upgrade', yesNo(management?.autoUpgrade)],
    ['Auto-Repair', yesNo(management?.autoRepair)],
  ];
}
