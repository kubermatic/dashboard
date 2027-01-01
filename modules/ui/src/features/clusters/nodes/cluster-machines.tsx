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

import {CodeBlock, DataTable, Section, Spinner, StatusBadge, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, RotateCw, Trash2} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import type {Cluster, NodeDeployment} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useClusterReady} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {getProvider} from '@/lib/clusters';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {compareVersions} from '@/lib/versions';
import {useDeploymentActions} from './actions';
import {deploymentStatus, replicasOf, useClusterNodes, useDeployments} from './data';
import {OPERATING_SYSTEMS, systemOf} from './model';
import {NodeList} from './node-list';

interface ClusterMachinesProps {
  projectId: string;
  cluster: Cluster;
}

const kubeletOf = ({spec}: NodeDeployment): string => spec?.template.versions?.kubelet ?? '';

/** The machine deployments of a cluster, and all of its nodes. */
export function ClusterMachines({projectId, cluster}: ClusterMachinesProps): ReactNode {
  const navigate = useNavigate();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const ready = useClusterReady(projectId, cluster);
  const deployments = useDeployments(projectId, cluster.id!, ready);
  const nodes = useClusterNodes(projectId, cluster.id!, ready).data;
  const [dialog, open] = useDeploymentActions({projectId, cluster});
  const provider = getProvider(cluster);
  const urlOf = ({id}: NodeDeployment): string => `/projects/${projectId}/clusters/${cluster.id}/md/${id}`;

  const columns: ColumnDef<NodeDeployment>[] = [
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
      accessorFn: deployment => deploymentStatus(deployment).text,
      cell: ({row: {original: deployment}}) => {
        const {tone, text} = deploymentStatus(deployment);
        return <StatusBadge tone={tone}>{text}</StatusBadge>;
      },
    },
    {
      id: 'replicas',
      header: 'Replicas',
      enableSorting: false,
      cell: ({row}) => {
        const {text, note} = replicasOf(row.original);
        return (
          <>
            {text}
            {note && <span className="block text-xs whitespace-normal text-muted-foreground">{note}</span>}
          </>
        );
      },
    },
    {
      id: 'version',
      header: 'Kubelet Version',
      accessorFn: deployment => `v${kubeletOf(deployment)}`,
      sortFn: (a, b) => compareVersions(kubeletOf(a.original), kubeletOf(b.original)),
    },
    ...(provider === 'aws'
      ? [
          {
            id: 'zone',
            header: 'Availability Zone',
            accessorFn: ({spec}) => spec?.template.cloud.aws?.availabilityZone,
          } satisfies ColumnDef<NodeDeployment>,
        ]
      : []),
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
                label="Restart Machine Deployment"
                icon={<RotateCw />}
                allowed={can('machineDeployments', 'edit')}
                onClick={() => open('restart', deployment)}
              />
              <RowAction
                label="Edit Machine Deployment"
                icon={<Pencil />}
                allowed={can('machineDeployments', 'edit')}
                onClick={() => open('edit', deployment)}
              />
              <RowAction
                label="Delete Machine Deployment"
                icon={<Trash2 />}
                allowed={can('machineDeployments', 'delete')}
                onClick={() => open('delete', deployment)}
              />
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <Section
        title="Machine Deployments"
        actions={
          // These machines join by themselves.
          provider !== 'bringyourown' && (
            <PageAction
              label="Add Machine Deployment"
              icon={<Plus />}
              allowed={ready && can('machineDeployments', 'create')}
              reason={ready ? NO_PERMISSION : 'Cluster is not healthy'}
              onClick={() => open('add')}
            />
          )
        }
      >
        <div className="flex flex-col gap-4">
          {provider === 'edge' && <EdgeInstructions />}
          <DataTable
            caption="Machine Deployments"
            data={deployments.data ?? []}
            columns={columns}
            getRowId={({id = ''}) => id}
            loading={ready && deployments.isPending}
            error={deployments.data ? undefined : deployments.error}
            onRetry={() => void deployments.refetch()}
            emptyMessage="No machine deployments available."
            initialSorting={[{id: 'name', desc: false}]}
            pageSize={itemsPerPage}
            onRowClick={deployment => void navigate(urlOf(deployment))}
          />
          {provider === 'bringyourown' && <JoinInstructions url={cluster.status?.url} />}
        </div>
      </Section>
      {!!nodes?.length && (
        <Section title="Nodes">
          <NodeList nodes={nodes} projectId={projectId} cluster={cluster} />
        </Section>
      )}
      {dialog}
    </>
  );
}

function EdgeInstructions(): ReactNode {
  return (
    <div className="flex flex-col gap-2 text-sm">
      To interact with cluster pods (reading logs, exec into containers, etc…), cluster CSRs must be approved manually
      per worker node:
      <CodeBlock>kubectl get csr</CodeBlock>
      <CodeBlock>kubectl certificate approve [csr-name]</CodeBlock>
    </div>
  );
}

function JoinInstructions({url = ''}: {url?: string}): ReactNode {
  return (
    <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm">
      <li>
        Install kubeadm on your local system and the worker node,{' '}
        <a
          href="https://kubernetes.io/docs/setup/independent/install-kubeadm/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          learn how
        </a>
        .
      </li>
      <li>
        Create a token for the new node on your local system:
        <CodeBlock className="mt-2">kubeadm token --kubeconfig kubeconfig create --print-join-command</CodeBlock>
      </li>
      <li>
        Use the generated command on the worker node, it should look like this:
        <CodeBlock className="mt-2">
          {`kubeadm join --token [TOKEN] ${url} --discovery-token-ca-cert-hash sha256:[HASH]`}
        </CodeBlock>
      </li>
    </ol>
  );
}
