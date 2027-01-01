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
  DataTable,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  Meter,
  Spinner,
  StatusBadge,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteMachineDeploymentNode, type Cluster, type Node, type NodeMetric} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {SystemName} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import type {Provider} from '@/lib/clusters';
import {usePermission} from '@/lib/permissions';
import {compareVersions} from '@/lib/versions';
import {PROVIDER_FORMS} from '../providers';
import {deploymentsKey, type Status} from './data';
import {OPERATING_SYSTEMS, systemOf} from './model';
import {Labels, Properties, toProperties, type Property} from './properties';

interface NodeListProps {
  nodes?: Node[];
  loading?: boolean;
  /** Why the nodes cannot be loaded. */
  error?: Error | null;
  onRetry?: () => void;
  metrics?: NodeMetric[];
  /** Lets users delete nodes. Without it the list is read-only, as for external clusters. */
  projectId?: string;
  cluster?: Cluster;
}

/** The nodes of a cluster or of a machine deployment. A click on one shows everything about it. */
export function NodeList(props: NodeListProps): ReactNode {
  const {nodes = [], loading, error, onRetry, metrics, projectId, cluster} = props;
  const {itemsPerPage} = useUserSettings();
  const [shownId, setShownId] = useState<string>();
  const [deleting, setDeleting] = useState<Node>();
  const shown = nodes.find(node => keyOf(node) === shownId);

  const columns: ColumnDef<Node>[] = [
    {
      id: 'name',
      header: 'Name',
      accessorFn: nodeName,
      cell: ({row: {original: node}}) => (
        <button
          type="button"
          className="text-left font-medium break-all hover:underline"
          onClick={event => {
            event.stopPropagation();
            setShownId(keyOf(node));
          }}
        >
          {nodeName(node)}
        </button>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: node => nodeStatus(node).text,
      cell: ({row: {original: node}}) => {
        const {tone, text} = nodeStatus(node);
        return <StatusBadge tone={tone}>{text}</StatusBadge>;
      },
    },
    {
      id: 'version',
      header: 'kubelet Version',
      accessorFn: kubeletOf,
      sortFn: (a, b) => compareVersions(kubeletOf(a.original), kubeletOf(b.original)),
    },
    {
      id: 'addresses',
      header: 'IP Addresses',
      enableSorting: false,
      cell: ({row}) => <Addresses node={row.original} />,
    },
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    ...(projectId && cluster
      ? [
          {
            id: 'actions',
            header: '',
            enableSorting: false,
            cell: ({row}) => <DeleteAction projectId={projectId} node={row.original} onClick={setDeleting} />,
          } satisfies ColumnDef<Node>,
        ]
      : []),
  ];

  return (
    <>
      <DataTable
        caption="Nodes"
        data={nodes}
        columns={columns}
        getRowId={keyOf}
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyMessage="No nodes available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={node => setShownId(keyOf(node))}
      />
      {shown && (
        <Drawer open onOpenChange={open => !open && setShownId(undefined)}>
          <DrawerContent size="lg">
            <DrawerHeader>
              <DrawerTitle className="break-all">{nodeName(shown)}</DrawerTitle>
            </DrawerHeader>
            <DrawerBody className="flex flex-col gap-4">
              <NodeDetails node={shown} metrics={metrics?.find(({name}) => name === shown.name)} />
            </DrawerBody>
          </DrawerContent>
        </Drawer>
      )}
      {deleting && projectId && cluster && (
        <DeleteDialog
          title="Delete Node"
          description={
            <>
              Delete <b>{nodeName(deleting)}</b> node of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() =>
            deleteMachineDeploymentNode({
              path: {project_id: projectId, cluster_id: cluster.id!, node_id: deleting.id!},
              throwOnError: true,
            })
          }
          success={`Removing the ${nodeName(deleting)} node from the ${cluster.name} cluster`}
          invalidate={[
            deploymentsKey(projectId, cluster.id!),
            ['cluster-nodes', projectId, cluster.id],
            ['machine-deployment-nodes', projectId, cluster.id],
          ]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

interface DeleteActionProps {
  projectId: string;
  node: Node;
  onClick: (node: Node) => void;
}

function DeleteAction({projectId, node, onClick}: DeleteActionProps): ReactNode {
  const allowed = usePermission(projectId)('nodes', 'delete');
  return (
    <div className="flex justify-end">
      {node.deletionTimestamp ? (
        <Spinner label="Deleting" />
      ) : (
        <RowAction
          id={`km-delete-node-${node.name}`}
          label="Delete Node"
          icon={<Trash2 />}
          allowed={allowed}
          onClick={() => onClick(node)}
        />
      )}
    </div>
  );
}

/** The use of CPU and memory of a node. */
export function NodeMetrics({metrics}: {metrics: NodeMetric}): ReactNode {
  // The API sends the memory in MiB, whatever the names say.
  const {cpuTotalMillicores, cpuAvailableMillicores, memoryTotalBytes, memoryAvailableBytes} = metrics;
  const rows: [label: string, unit: string, used?: number, total?: number][] = [
    ['CPU Usage', 'millicores', cpuTotalMillicores, cpuAvailableMillicores],
    ['Memory Usage', 'MiB', memoryTotalBytes, memoryAvailableBytes],
  ];
  return rows.map(([label, unit, used = 0, total = 0]) => (
    <Meter
      key={label}
      label={label}
      value={total ? Math.min((used / total) * 100, 100) : 0}
      valueText={`${used} / ${total} ${unit}`}
    />
  ));
}

function NodeDetails({node, metrics}: {node: Node; metrics?: NodeMetric}): ReactNode {
  const {name, id, spec, status = {}} = node;
  const {nodeInfo, capacity, errorMessage} = status;
  const cloud = spec?.cloud ?? {};
  const [provider] = (Object.keys(cloud) as Provider[]).filter(key => PROVIDER_FORMS[key]?.nodes);
  const lines = provider ? PROVIDER_FORMS[provider]!.nodes!.summary(cloud[provider as keyof typeof cloud]!) : [];
  const os = systemOf(spec?.operatingSystem);
  const items: Property[] = [
    ['Name', name],
    ['Machine', id?.replace('machine-', '')],
    ['Kernel Version', nodeInfo?.kernelVersion],
    ['Container Runtime Version', nodeInfo?.containerRuntimeVersion],
    ['Node Capacity', capacity?.cpu && capacity.memory && `${capacity.cpu} CPU, ${formatMemory(capacity.memory)}`],
    [
      'Operating System',
      os ? (
        <SystemName key="os" system={os}>
          {OPERATING_SYSTEMS[os]}
        </SystemName>
      ) : (
        nodeInfo?.operatingSystem
      ),
    ],
    ['Architecture', nodeInfo?.architecture],
    ['SSH Key Username', spec?.sshUserName],
    ...toProperties(lines),
    ['Labels', spec?.labels && <Labels values={spec.labels} empty="No assigned labels" />],
  ];
  return (
    <>
      {errorMessage && <Alert tone="error">{errorMessage}</Alert>}
      {metrics && <NodeMetrics metrics={metrics} />}
      <Properties items={items} />
    </>
  );
}

function Addresses({node}: {node: Node}): ReactNode {
  const addresses = node.status?.addresses ?? [];
  const kinds = [
    ['Int. IP', 'InternalIP'],
    ['Ext. IP', 'ExternalIP'],
  ] as const;
  return (
    <ul>
      {kinds.flatMap(([label, kind]) =>
        addresses
          .filter(({type}) => type === kind)
          .map(({address = ''}) => (
            <li key={kind + address} className="flex items-center gap-1">
              {label}: {address}
              {/* The row itself is clickable. */}
              <span onClick={event => event.stopPropagation()}>
                <CopyButton value={address} label={`Copy ${address}`} />
              </span>
            </li>
          )),
      )}
    </ul>
  );
}

const keyOf = ({id, name}: Node): string => id || name || '';
const kubeletOf = ({status}: Node): string => status?.nodeInfo?.kubeletVersion ?? '';

/** Nodes on AWS have the name of their host. The one of the machine says more. */
const nodeName = ({id, name = '', spec}: Node): string => (spec?.cloud?.aws && id ? id.replace('machine-', '') : name);

export function nodeStatus({deletionTimestamp, status}: Node): Status {
  if (deletionTimestamp) {
    return {tone: 'error', text: 'Deleting'};
  }
  if (status?.errorMessage) {
    return {tone: 'error', text: 'Failed'};
  }
  return status?.nodeInfo?.kubeletVersion
    ? {tone: 'success', text: 'Running'}
    : {tone: 'pending', text: 'Provisioning'};
}

const UNITS = ['Ki', 'Mi', 'Gi', 'Ti'];

/** "16393244Ki" as "15.63 Gi". */
export function formatMemory(memory: string): string {
  const [, digits, unit] = /^(\d+)(Ki|Mi|Gi|Ti)$/.exec(memory) ?? [];
  if (!digits || !unit) {
    return memory;
  }
  let amount = Number(digits);
  let i = UNITS.indexOf(unit);
  while (amount >= 1024 && i < UNITS.length - 1) {
    amount /= 1024;
    i++;
  }
  return `${Number(amount.toFixed(2))} ${UNITS[i]}`;
}
