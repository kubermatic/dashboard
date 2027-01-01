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
  Badge,
  Button,
  CopyButton,
  ErrorState,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  Tooltip,
} from '@kubermatic/ui-kit';
import {Download, EllipsisVertical} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, Navigate, useParams} from 'react-router';
import {ApiError} from '@/api/errors';
import type {ExternalCluster, Node} from '@/api/generated';
import {PageAction} from '@/components/action-button';
import {EventList} from '@/components/event-list';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useProjectId} from '@/data/projects';
import {getExternalProvider} from '@/lib/clusters';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {openInNewTab} from '../details/kubeconfig';
import {versionChoices} from '../details/summary';
import {NodeList, NodeMetrics} from '../nodes/node-list';
import {Labels, Properties, type Property} from '../nodes/properties';
import {
  isDeleted,
  isImported,
  listPage,
  useExternalCluster,
  useExternalEvents,
  useExternalMachineDeployments,
  useExternalMetrics,
  useExternalNodes,
  useExternalNodesMetrics,
  useExternalUpgrades,
} from './data';
import {
  ControlPlaneVersionDialog,
  DeleteClusterDialog,
  DisconnectDialog,
  EditConnectionDialog,
  RESTRICTED,
} from './dialogs';
import {Machines} from './machines';
import {ExternalStatus} from './status';

/** Only then the API can ask the cluster for something. */
function isRunning(cluster: ExternalCluster): boolean {
  const state = cluster.status?.state;
  // Like the classic UI, which does not treat a KubeOne cluster with a warning as running.
  return state === 'Running' || (state === 'Warning' && getExternalProvider(cluster) !== 'kubeOne');
}

function hasKubeconfig(cluster: ExternalCluster): boolean {
  const state = cluster.status?.state ?? '';
  return getExternalProvider(cluster) === 'kubeOne'
    ? !['', 'Deleting', 'Error', 'Provisioning', 'Unknown'].includes(state)
    : ['Running', 'Warning', 'Reconciling'].includes(state);
}

/** The page of an external cluster, also of one that was created with KubeOne. */
export function ExternalClusterPage(): ReactNode {
  const projectId = useProjectId();
  const {clusterID = ''} = useParams();
  const {data: cluster, error, refetch} = useExternalCluster(projectId, clusterID);

  // Also when the cluster is gone while the page is open.
  if (error instanceof ApiError && error.status === 404) {
    return <Navigate to={cluster ? `/projects/${projectId}/${listPage(cluster)}` : '/404'} replace />;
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

interface DetailsProps {
  projectId: string;
  cluster: ExternalCluster;
}

function Details({projectId, cluster}: DetailsProps): ReactNode {
  const {id = '', name = ''} = cluster;
  const provider = getExternalProvider(cluster);
  const kubeOne = provider === 'kubeOne';
  const running = isRunning(cluster);
  const metrics = useExternalMetrics(projectId, id, running);
  const events = useExternalEvents(projectId, id);

  const cloud = provider !== 'bringYourOwn' && !kubeOne;
  const deployments = useExternalMachineDeployments(projectId, id, running && provider !== 'bringYourOwn');
  // KubeOne clusters may have machines that are not in a machine deployment.
  const showNodes = !cloud && !(kubeOne && (!!deployments.data?.length || deployments.isLoadingError));

  return (
    <Page>
      <PageHeader
        back={{
          label: kubeOne ? 'Back to KubeOne Clusters' : 'Back to External Clusters',
          render: <Link to={`/projects/${projectId}/${listPage(cluster)}`} />,
        }}
        title={name}
        status={
          <>
            <CopyButton value={name} label="Copy cluster name" />
            <ExternalStatus cluster={cluster} />
            <Badge variant="secondary">{kubeOne ? 'KubeOne' : 'External'}</Badge>
            {!kubeOne && isImported(cluster) && <Badge variant="secondary">Imported</Badge>}
          </>
        }
        actions={<Actions projectId={projectId} cluster={cluster} />}
      />
      <PageContent>
        <Section title="Properties" actions={<VersionAction projectId={projectId} cluster={cluster} />}>
          <Properties items={propertiesOf(cluster)} />
        </Section>
        {metrics && (metrics.nodes || metrics.controlPlane) && (
          <Section title="Metrics">
            <div className="flex max-w-xl flex-col gap-4">
              {metrics.nodes && <NodeMetrics metrics={metrics.nodes} />}
              <Properties
                items={[
                  // The API sends the memory in MiB, whatever the name says.
                  ['Control Plane CPU Usage', withUnit(metrics.controlPlane?.cpuTotalMillicores, 'millicores')],
                  ['Control Plane Memory Usage', withUnit(metrics.controlPlane?.memoryTotalBytes, 'MiB')],
                ]}
              />
            </div>
          </Section>
        )}
        {!showNodes && (
          <Machines
            projectId={projectId}
            cluster={cluster}
            running={running}
            deployments={deployments.data}
            loading={running && deployments.isPending}
            error={deployments.data ? undefined : deployments.error}
            onRetry={() => void deployments.refetch()}
          />
        )}
        {showNodes && (
          <Nodes projectId={projectId} clusterId={id} running={running} waiting={kubeOne && deployments.isPending} />
        )}
        <Section title="Events">
          <EventList query={events} />
        </Section>
      </PageContent>
    </Page>
  );
}

const withUnit = (value: number | undefined, unit: string): string | undefined =>
  value ? `${value} ${unit}` : undefined;

interface NodesProps {
  projectId: string;
  clusterId: string;
  running: boolean;
  /** It is not known yet whether there are machine deployments instead. */
  waiting: boolean;
}

function Nodes({projectId, clusterId, running, waiting}: NodesProps): ReactNode {
  const nodes = useExternalNodes(projectId, clusterId, running);
  const metrics = useExternalNodesMetrics(projectId, clusterId, running);
  return (
    <Section title="Nodes">
      <NodeList
        nodes={nodes.data as Node[]}
        metrics={metrics}
        loading={running && (nodes.isPending || waiting)}
        error={nodes.data ? undefined : nodes.error}
        onRetry={() => void nodes.refetch()}
      />
    </Section>
  );
}

function VersionAction({projectId, cluster}: DetailsProps): ReactNode {
  const [open, setOpen] = useState(false);
  const allowed = usePermission(projectId)('clusters', 'edit') && isRunning(cluster);
  const {id = '', spec} = cluster;
  const upgrades = useExternalUpgrades(projectId, id, allowed);
  const {versions, restricted} = versionChoices(spec?.version ?? '', allowed ? upgrades : []);
  if (versions.length === 0) {
    return restricted && <p className="max-w-md text-sm text-muted-foreground">{RESTRICTED}</p>;
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Change Version
      </Button>
      {open && (
        <ControlPlaneVersionDialog
          projectId={projectId}
          cluster={cluster}
          versions={versions}
          restricted={restricted}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Actions({projectId, cluster}: DetailsProps): ReactNode {
  const can = usePermission(projectId);
  const [open, setOpen] = useState<'edit' | 'disconnect' | 'delete'>();
  const dialog = {projectId, cluster, onClose: () => setOpen(undefined)};
  const provider = getExternalProvider(cluster);

  const item = (id: string | undefined, label: string, allowed: boolean, action: typeof open): ReactNode => {
    const entry = (
      <MenuItem
        id={id}
        variant={action === 'edit' ? 'default' : 'destructive'}
        disabled={!allowed}
        onClick={() => setOpen(action)}
      >
        {label}
      </MenuItem>
    );
    return allowed ? (
      entry
    ) : (
      <Tooltip content={NO_PERMISSION}>
        <span className="block">{entry}</span>
      </Tooltip>
    );
  };

  return (
    <>
      <PageAction
        label="Get Kubeconfig"
        icon={<Download />}
        secondary
        allowed={hasKubeconfig(cluster)}
        reason="The cluster is not running."
        onClick={() => openInNewTab(`/api/v2/projects/${projectId}/kubernetes/clusters/${cluster.id}/kubeconfig`)}
      />
      <Menu>
        <MenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
          <EllipsisVertical />
        </MenuTrigger>
        <MenuContent align="end">
          {provider === 'bringYourOwn' && item(undefined, 'Edit Connection', can('clusters', 'edit'), 'edit')}
          {item('km-disconnect-external-cluster-btn', 'Disconnect Cluster', can('clusters', 'delete'), 'disconnect')}
          {provider !== 'kubeOne' &&
            !isImported(cluster) &&
            !isDeleted(cluster) &&
            item('km-delete-external-cluster-btn', 'Delete Cluster', can('clusters', 'delete'), 'delete')}
        </MenuContent>
      </Menu>
      {open === 'edit' && <EditConnectionDialog {...dialog} />}
      {open === 'disconnect' && <DisconnectDialog {...dialog} />}
      {open === 'delete' && <DeleteClusterDialog {...dialog} />}
    </>
  );
}

const DOCKER =
  'Support for docker will be removed with Kubernetes 1.24 release. It is recommended to switch to containerd as container runtime.';

function propertiesOf(cluster: ExternalCluster): Property[] {
  const {id = '', cloud, spec, status, labels, creationTimestamp} = cluster;
  const provider = getExternalProvider(cluster);
  const {aksclusterSpec: aks, eksclusterSpec: eks, gkeclusterSpec: gke} = spec ?? {};
  const yesNo = (value?: boolean): string | undefined => (value === undefined ? undefined : value ? 'Yes' : 'No');
  const labelsOf = (values?: object): ReactNode => values && <Labels values={values as Record<string, string>} />;
  const names = (values: string[] = []): ReactNode => values.length > 0 && values.join(', ');
  const time = (value?: string): ReactNode => value && <RelativeTime value={value} />;

  const byProvider: Partial<Record<NonNullable<typeof provider>, Property[]>> = {
    aks: [
      ['Location', cloud?.aks?.location],
      ['Resource Group', cloud?.aks?.resourceGroup],
      ['Provisioning State', status?.aks?.provisioningState],
      ['Power State', status?.aks?.powerState],
      ['DNS Prefix', aks?.dnsPrefix],
      ['Enable RBAC', yesNo(aks?.enableRBAC)],
      ['FQDN', aks?.fqdn],
      ['Network Profile', labelsOf(aks?.networkProfile)],
    ],
    eks: [
      ['Region', cloud?.eks?.region],
      ['VPC ID', eks?.vpcConfigRequest?.vpcId],
      ['Subnet IDs', names(eks?.vpcConfigRequest?.subnetIds)],
      ['Security Group IDs', names(eks?.vpcConfigRequest?.securityGroupIds)],
      ['Kubernetes Network Config', labelsOf(eks?.kubernetesNetworkConfig)],
      ['Created', time(eks?.createdAt)],
    ],
    gke: [
      ['Zone', cloud?.gke?.zone],
      ['Cluster IPv4 CIDR', gke?.clusterIpv4Cidr],
      ['Default Max Pods Constraint', gke?.defaultMaxPodsConstraint],
      ['Sub Network', gke?.subnetwork],
      ['Created', time(gke?.createTime)],
    ],
    kubeOne: [
      [
        'Container Runtime',
        spec?.containerRuntime && (
          <>
            {spec.containerRuntime}
            {spec.containerRuntime === 'docker' && (
              <span className="block text-xs text-muted-foreground">{DOCKER}</span>
            )}
          </>
        ),
      ],
    ],
  };
  return [
    ['Control Plane Version', spec?.version],
    [
      'Cluster ID',
      <span key="id" className="flex items-center gap-1">
        {id}
        <CopyButton value={id} label="Copy cluster ID" />
      </span>,
    ],
    [
      'Provider',
      <ProviderLogo key="provider" provider={provider === 'kubeOne' ? cloud?.kubeOne?.providerName : provider} />,
    ],
    ...((provider && byProvider[provider]) ?? []),
    ['Labels', labels && <Labels values={labels} empty="No assigned labels" />],
    ['Imported', (provider === 'kubeOne' || isImported(cluster)) && time(creationTimestamp)],
  ];
}
