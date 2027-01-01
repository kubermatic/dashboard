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

import {ConfirmDialog, Field, Input, ListPage, Spinner, type ColumnDef} from '@kubermatic/ui-kit';
import {KeyRound, Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  addServiceAccountToProject,
  deleteServiceAccount,
  updateServiceAccount,
  type ServiceAccount,
} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {RelativeTime} from '@/components/relative-time';
import {EDITOR, PROJECT_MANAGER, RoleField, VIEWER} from '@/components/role-field';
import {serviceAccountsKey, useServiceAccounts} from '@/data/access';
import {useUserSettings} from '@/data/me';
import {useProject, useProjectId} from '@/data/projects';
import {notify} from '@/lib/notify';
import {roleName, usePermission} from '@/lib/permissions';
import {displayName, required} from '@/lib/validation';
import {TokensDrawer} from './tokens';

const ROLES = [PROJECT_MANAGER, EDITOR, VIEWER];

export function ServiceAccountsPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<ServiceAccount>();
  const [editing, setEditing] = useState<ServiceAccount>();
  const [deleting, setDeleting] = useState<ServiceAccount>();

  const accounts = useServiceAccounts(projectId);

  const columns: ColumnDef<ServiceAccount>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: account}}) => <span id={`km-serviceaccount-name-${account.name}`}>{account.name}</span>,
    },
    {id: 'group', header: 'Group', accessorFn: account => roleName(account.group)},
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: account}}) =>
        account.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <div className="flex justify-end gap-1">
            <RowAction label="Show tokens" icon={<KeyRound />} allowed onClick={() => setSelected(account)} />
            <RowAction
              id={`km-edit-dialog-${account.name}`}
              label="Edit service account"
              icon={<Pencil />}
              allowed={can('serviceaccounts', 'edit')}
              onClick={() => setEditing(account)}
            />
            <RowAction
              id={`km-delete-serviceaccount-${account.name}`}
              label="Delete service account"
              icon={<Trash2 />}
              allowed={can('serviceaccounts', 'delete')}
              onClick={() => setDeleting(account)}
            />
          </div>
        ),
    },
  ];

  return (
    <>
      <ListPage
        title="Service Accounts"
        actions={
          <PageAction
            id="km-create-serviceaccount-top-btn"
            label="Create Service Account"
            icon={<Plus />}
            allowed={can('serviceaccounts', 'create')}
            onClick={() => setCreating(true)}
          />
        }
        data={accounts.data ?? []}
        columns={columns}
        getRowId={account => account.id ?? ''}
        loading={accounts.isPending}
        error={accounts.data ? undefined : accounts.error}
        onRetry={() => void accounts.refetch()}
        emptyMessage="No service accounts available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={account => !account.deletionTimestamp && setSelected(account)}
      />
      {creating && <ServiceAccountDialog projectId={projectId} onClose={() => setCreating(false)} />}
      {editing && (
        <ServiceAccountDialog projectId={projectId} account={editing} onClose={() => setEditing(undefined)} />
      )}
      {deleting && (
        <DeleteServiceAccountDialog projectId={projectId} account={deleting} onClose={() => setDeleting(undefined)} />
      )}
      {selected && <TokensDrawer projectId={projectId} account={selected} onClose={() => setSelected(undefined)} />}
    </>
  );
}

const schema = z.object({name: displayName, group: required});

/** Edits the given service account, or creates a new one. */
function ServiceAccountDialog(props: {projectId: string; account?: ServiceAccount; onClose: () => void}): ReactNode {
  const {projectId, account, onClose} = props;
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const title = account ? 'Edit Service Account' : 'Create Service Account';
  const form = useForm({
    resolver: zodResolver(schema),
    // The API returns the group with a project suffix, such as "editors-abc123".
    defaultValues: {name: account?.name ?? '', group: account?.group?.replace(/-\w+$/, '') ?? EDITOR.value},
    mode: 'onTouched',
  });
  const {errors} = form.formState;

  const save = useMutation({
    mutationFn: async ({name, group}: z.infer<typeof schema>): Promise<string> => {
      if (account) {
        const {id, creationTimestamp, deletionTimestamp, status} = account;
        await updateServiceAccount({
          path: {project_id: projectId, serviceaccount_id: id!},
          body: {id, name, group, creationTimestamp, deletionTimestamp, status},
          throwOnError: true,
        });
        return `Updated the ${name} service account`;
      }
      await addServiceAccountToProject({path: {project_id: projectId}, body: {name, group}, throwOnError: true});
      return `Created the ${name} service account in the ${projectName} project`;
    },
    onSuccess: message => {
      notify.success(message);
      void queryClient.invalidateQueries({queryKey: serviceAccountsKey(projectId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={title}
      submitLabel={account ? 'Save Changes' : title}
      submitId={account ? undefined : 'km-create-serviceaccount-dialog-create-btn'}
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <Field label="Name" required error={errors.name?.message}>
        <Input id="km-create-serviceaccount-dialog-name-input" autoComplete="off" {...form.register('name')} />
      </Field>
      <Controller
        control={form.control}
        name="group"
        render={({field}) => <RoleField label="Group" roles={ROLES} value={field.value} onChange={field.onChange} />}
      />
    </FormDialog>
  );
}

function DeleteServiceAccountDialog(props: {
  projectId: string;
  account: ServiceAccount;
  onClose: () => void;
}): ReactNode {
  const {projectId, account, onClose} = props;
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const remove = useMutation({
    mutationFn: () =>
      deleteServiceAccount({path: {project_id: projectId, serviceaccount_id: account.id!}, throwOnError: true}),
    onSuccess: () => {
      notify.success(`Removed the ${account.name} service account from the ${projectName} project`);
      void queryClient.invalidateQueries({queryKey: serviceAccountsKey(projectId)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Delete Service Account"
      description={
        <>
          Delete <b>{account.name}</b> service account of <b>{projectName}</b> project permanently?
        </>
      }
      confirmLabel="Delete"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}
