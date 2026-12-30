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

import {Badge, DataTable, ToggleGroup, ToggleGroupItem, type ColumnDef} from '@kubermatic/ui-kit';
import {Download, Link, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteClusterServiceAccount, type Cluster, type ClusterServiceAccount} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useClusterReady} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {rbacKeys, revoke, useAccess, useClusterServiceAccounts, type Access, type Kind} from './data';
import {accountId, AddBindingDialog, AddServiceAccountDialog} from './dialogs';

const KINDS: [Kind, string][] = [
  ['ServiceAccount', 'Service Accounts'],
  ['User', 'Users'],
  ['Group', 'Groups'],
];

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Who has access to a cluster. */
export function ClusterRbac({projectId, cluster}: Props): ReactNode {
  const clusterId = cluster.id!;
  const can = usePermission(projectId);
  const mayAdd = can('rbac', 'create');
  const ready = useClusterReady(projectId, cluster);
  const [kind, setKind] = useState<Kind>('ServiceAccount');
  const [addingAccount, setAddingAccount] = useState(false);
  /** An account to preselect, or true. */
  const [addingBinding, setAddingBinding] = useState<ClusterServiceAccount | true>();
  const [revoking, setRevoking] = useState<Access>();

  const add = {
    icon: <Plus />,
    allowed: ready && mayAdd,
    reason: mayAdd ? 'The cluster is not running.' : NO_PERMISSION,
  };
  const table = {projectId, cluster, ready, onRevoke: setRevoking};
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label="Show bindings of"
          value={[kind]}
          // Deselecting the current one changes nothing.
          onValueChange={([next]) => next && setKind(next as Kind)}
        >
          {KINDS.map(([value, label]) => (
            <ToggleGroupItem key={value} value={value}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="flex flex-wrap gap-2">
          {kind === 'ServiceAccount' && (
            <PageAction {...add} label="Add Service Account" onClick={() => setAddingAccount(true)} />
          )}
          <PageAction {...add} label="Add Binding" onClick={() => setAddingBinding(true)} />
        </div>
      </div>
      {kind === 'ServiceAccount' ? (
        <ServiceAccounts {...table} onBind={setAddingBinding} />
      ) : (
        <Bindings key={kind} {...table} kind={kind} />
      )}
      {addingAccount && (
        <AddServiceAccountDialog projectId={projectId} cluster={cluster} onClose={() => setAddingAccount(false)} />
      )}
      {addingBinding && (
        <AddBindingDialog
          projectId={projectId}
          cluster={cluster}
          kind={kind}
          account={addingBinding === true ? undefined : addingBinding}
          onClose={() => setAddingBinding(undefined)}
        />
      )}
      {revoking && (
        <DeleteDialog
          title="Delete Binding"
          description={
            <>
              Delete binding of {KIND_NAMES[revoking.kind]} <b>{revoking.name}</b> to <b>{revoking.role}</b> in{' '}
              <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() => revoke(projectId, clusterId, revoking)}
          success={`Removed ${revoking.name} ${revoking.kind} from the binding`}
          invalidate={rbacKeys(projectId, clusterId)}
          onClose={() => setRevoking(undefined)}
        />
      )}
    </div>
  );
}

const KIND_NAMES: Record<Kind, string> = {ServiceAccount: 'service account', User: 'user', Group: 'group'};

interface TableProps extends Props {
  ready: boolean;
  onRevoke: (access: Access) => void;
}

/** What users or groups may do in the cluster. */
function Bindings({projectId, cluster, ready, kind, onRevoke}: TableProps & {kind: Kind}): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const mayDelete = usePermission(projectId)('rbac', 'delete');
  const access = useAccess(projectId, cluster.id!, ready);

  const columns: ColumnDef<Access>[] = [
    {accessorKey: 'name', header: kind},
    {id: 'scope', header: 'Scope', accessorFn: ({namespace}) => (namespace ? 'Namespace' : 'Cluster')},
    {accessorKey: 'role', header: 'Cluster Role', enableSorting: false},
    {accessorKey: 'namespace', header: 'Namespace', enableSorting: false},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row}) => (
        <div className="flex justify-end">
          <RowAction
            label="Delete Binding"
            icon={<Trash2 />}
            allowed={mayDelete}
            onClick={() => onRevoke(row.original)}
          />
        </div>
      ),
    },
  ];
  return (
    <DataTable
      caption="Bindings"
      data={(access.data ?? []).filter(item => item.kind === kind)}
      columns={columns}
      getRowId={({name, role, namespace}) => [namespace, role, name].join('/')}
      loading={access.isPending}
      error={access.data ? undefined : access.error}
      onRetry={() => void access.refetch()}
      emptyMessage="No bindings available."
      enableSearch={false}
      initialSorting={[{id: 'scope', desc: false}]}
      pageSize={itemsPerPage}
    />
  );
}

function ServiceAccounts(props: TableProps & {onBind: (account: ClusterServiceAccount) => void}): ReactNode {
  const {projectId, cluster, ready, onRevoke, onBind} = props;
  const clusterId = cluster.id!;
  const {itemsPerPage} = useUserSettings();
  const can = usePermission(projectId);
  const mayDelete = can('rbac', 'delete');
  const accounts = useClusterServiceAccounts(projectId, clusterId, ready);
  const access = useAccess(projectId, clusterId, ready);
  const [deleting, setDeleting] = useState<ClusterServiceAccount>();

  const download = ({name, namespace}: ClusterServiceAccount): unknown =>
    window.open(
      `/api/v2/projects/${projectId}/clusters/${clusterId}/serviceaccount/${namespace}/${name}/kubeconfig`,
      '_blank',
      'noopener,noreferrer',
    );

  const columns: ColumnDef<ClusterServiceAccount>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'namespace', header: 'Service Account Namespace'},
    {
      id: 'bindings',
      header: 'Bindings',
      enableSorting: false,
      cell: ({row: {original: account}}) => {
        const own = (access.data ?? []).filter(
          ({kind, name, subjectNamespace}) =>
            kind === 'ServiceAccount' && name === account.name && subjectNamespace === account.namespace,
        );
        return own.length === 0 ? (
          access.data && <span className="text-muted-foreground">No bindings available.</span>
        ) : (
          <ul className="flex flex-col">
            {own.map(item => (
              <li key={`${item.namespace}/${item.role}`} className="flex items-center gap-2">
                <span>{item.role}</span>
                <Badge variant="secondary">{item.namespace ? `Namespace: ${item.namespace}` : 'Cluster'}</Badge>
                <RowAction
                  label={`Delete binding to ${item.role}`}
                  icon={<Trash2 />}
                  allowed={mayDelete}
                  onClick={() => onRevoke(item)}
                />
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: account}}) =>
        account.deletionTimestamp ? (
          <span className="text-muted-foreground">Deleting</span>
        ) : (
          <div className="flex justify-end gap-1">
            <RowAction
              label="Add Binding"
              icon={<Link />}
              allowed={can('rbac', 'create')}
              onClick={() => onBind(account)}
            />
            <RowAction label="Download Kubeconfig" icon={<Download />} allowed onClick={() => download(account)} />
            <RowAction
              label="Delete Service Account"
              icon={<Trash2 />}
              allowed={mayDelete}
              onClick={() => setDeleting(account)}
            />
          </div>
        ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Service Accounts"
        data={accounts.data ?? []}
        columns={columns}
        getRowId={accountId}
        loading={accounts.isPending}
        error={accounts.data ? undefined : accounts.error}
        onRetry={() => void accounts.refetch()}
        emptyMessage="No service accounts available."
        enableSearch={false}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {deleting && (
        <DeleteDialog
          title="Delete Service Account"
          description={
            <>
              Delete service account <b>{deleting.name}</b> of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() =>
            deleteClusterServiceAccount({
              path: {
                project_id: projectId,
                cluster_id: clusterId,
                namespace: deleting.namespace ?? '',
                service_account_id: deleting.name ?? '',
              },
              throwOnError: true,
            })
          }
          success={`Removed service account ${deleting.name} from ${cluster.name}`}
          invalidate={rbacKeys(projectId, clusterId)}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}
