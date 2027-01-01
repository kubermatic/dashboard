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

import {Badge, DataTable, Section, Spinner, StatusBadge, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {ExternalCluster, ExternalClusterMachineDeployment} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {externalClusterStatus, getExternalProvider, type Status} from '@/lib/clusters';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {compareVersions} from '@/lib/versions';
import {deploymentStatus} from '../nodes/data';
import {OPERATING_SYSTEMS, systemOf} from '../nodes/model';
import {clusterPage} from './data';
import {DeleteDeploymentDialog, UpdateDeploymentDialog} from './machine-dialogs';
import {AddPoolDialog} from './pool-dialogs';

/** KubeOne has machine deployments of Kubernetes. The other providers report a state themselves. */
const externalDeploymentStatus = (cluster: ExternalCluster, deployment: ExternalClusterMachineDeployment): Status =>
  getExternalProvider(cluster) === 'kubeOne'
    ? deploymentStatus(deployment)
    : externalClusterStatus({status: deployment.phase});

export const kubeletOf = ({spec}: ExternalClusterMachineDeployment): string => spec?.template.versions?.kubelet ?? '';

export const replicasOf = ({spec, status}: ExternalClusterMachineDeployment): string =>
  `${status?.readyReplicas ?? 0} / ${spec?.replicas ?? 0}`;

/** Whether the machines have an older minor version than the control plane of a KubeOne cluster. */
export function isOutdated(cluster: ExternalCluster, deployment: ExternalClusterMachineDeployment): boolean {
  const minor = (version: string): string => version.split('.').slice(0, 2).join('.');
  const kubelet = kubeletOf(deployment);
  return (
    getExternalProvider(cluster) === 'kubeOne' &&
    !!kubelet &&
    compareVersions(minor(cluster.spec?.version ?? ''), minor(kubelet)) > 0
  );
}

export const OUTDATED = 'Please update machine deployment version to match cluster version.';

interface MachinesProps {
  projectId: string;
  cluster: ExternalCluster;
  running: boolean;
  deployments?: ExternalClusterMachineDeployment[];
  loading: boolean;
  error?: Error | null;
  onRetry: () => void;
}

/** The machine deployments, which are node pools or node groups at the providers. */
export function Machines(props: MachinesProps): ReactNode {
  const {projectId, cluster, running, deployments = [], loading, error, onRetry} = props;
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [updating, setUpdating] = useState<ExternalClusterMachineDeployment>();
  const [deleting, setDeleting] = useState<ExternalClusterMachineDeployment>();
  const provider = getExternalProvider(cluster);
  const managed = provider !== 'kubeOne';
  const urlOf = ({id}: ExternalClusterMachineDeployment): string => `${clusterPage(projectId, cluster)}/md/${id}`;

  const columns: ColumnDef<ExternalClusterMachineDeployment>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: deployment}}) => (
        <Link
          id={`km-machine-deployment-${deployment.name}`}
          to={urlOf(deployment)}
          className="font-medium hover:underline"
          onClick={event => event.stopPropagation()}
        >
          {deployment.name}
        </Link>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: deployment => externalDeploymentStatus(cluster, deployment).text,
      cell: ({row}) => <DeploymentStatus cluster={cluster} deployment={row.original} />,
    },
    ...(provider === 'aks'
      ? [
          {
            id: 'provisioningState',
            header: 'Provisioning State',
            accessorFn: ({phase}) => phase?.aks?.provisioningState,
          } satisfies ColumnDef<ExternalClusterMachineDeployment>,
          {
            id: 'powerState',
            header: 'Power State',
            accessorFn: ({phase}) => phase?.aks?.powerState,
          } satisfies ColumnDef<ExternalClusterMachineDeployment>,
        ]
      : []),
    {id: 'replicas', header: 'Replicas (running / desired)', enableSorting: false, accessorFn: replicasOf},
    {
      id: 'version',
      header: 'Kubelet Version',
      accessorFn: deployment => `v${kubeletOf(deployment)}`,
      sortFn: (a, b) => compareVersions(kubeletOf(a.original), kubeletOf(b.original)),
      cell: ({row, getValue}) => (
        <span className="flex flex-wrap items-center gap-2">
          {getValue<string>()}
          {isOutdated(cluster, row.original) && (
            <Badge variant="honey" title={OUTDATED}>
              Update needed
            </Badge>
          )}
        </span>
      ),
    },
    {
      id: 'os',
      header: 'Operating System',
      accessorFn: ({spec}) => {
        const os = systemOf(spec?.template.operatingSystem);
        return os && OPERATING_SYSTEMS[os];
      },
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
      cell: ({row: {original: deployment}}) => (
        <div className="flex justify-end">
          {deployment.deletionTimestamp ? (
            <Spinner label="Deleting" />
          ) : (
            <>
              <RowAction
                label="Update Machine Deployment"
                icon={<Pencil />}
                allowed={can('machineDeployments', 'edit')}
                onClick={() => setUpdating(deployment)}
              />
              {managed && (
                <RowAction
                  label="Delete Machine Deployment"
                  icon={<Trash2 />}
                  allowed={can('machineDeployments', 'delete')}
                  onClick={() => setDeleting(deployment)}
                />
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Section
      title="Machine Deployments"
      description={
        provider === 'aks'
          ? "The provisioning state is the result of the last operation on a node pool. Nodes may still be running when it is 'Failed'. The power state only changes when a node pool is started or stopped."
          : undefined
      }
      actions={
        managed && (
          <PageAction
            label="Add Machine Deployment"
            icon={<Plus />}
            allowed={running && can('machineDeployments', 'create')}
            reason={running ? NO_PERMISSION : 'The cluster is not running.'}
            onClick={() => setAdding(true)}
          />
        )
      }
    >
      <DataTable
        caption="Machine Deployments"
        data={deployments}
        columns={columns}
        getRowId={({id = ''}) => id}
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyMessage="No machine deployments available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={deployment => void navigate(urlOf(deployment))}
      />
      {adding && <AddPoolDialog projectId={projectId} cluster={cluster} onClose={() => setAdding(false)} />}
      {updating && (
        <UpdateDeploymentDialog
          projectId={projectId}
          cluster={cluster}
          deployment={updating}
          onClose={() => setUpdating(undefined)}
        />
      )}
      {deleting && (
        <DeleteDeploymentDialog
          projectId={projectId}
          cluster={cluster}
          deployment={deleting}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </Section>
  );
}

interface DeploymentStatusProps {
  cluster: ExternalCluster;
  deployment: ExternalClusterMachineDeployment;
}

export function DeploymentStatus({cluster, deployment}: DeploymentStatusProps): ReactNode {
  const {tone, text} = externalDeploymentStatus(cluster, deployment);
  const message = deployment.phase?.state === 'Error' ? deployment.phase.statusMessage : undefined;
  return (
    <span className="flex max-w-80 flex-col items-start gap-1">
      <StatusBadge tone={tone}>{text}</StatusBadge>
      {message && <span className="text-xs break-words whitespace-normal text-muted-foreground">{message}</span>}
    </span>
  );
}
