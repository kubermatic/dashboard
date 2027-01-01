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
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import {addUserToProject, deleteUserFromProject, editUserInProject, type User} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {EDITOR, OWNER, RoleField, VIEWER} from '@/components/role-field';
import {membersKey, useMembers} from '@/data/access';
import {useMe, useUserSettings} from '@/data/me';
import {useProject, useProjectId} from '@/data/projects';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, roleInProject, roleName, usePermission} from '@/lib/permissions';
import {required} from '@/lib/validation';

const ROLES = [OWNER, EDITOR, VIEWER];

export function MembersPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const me = useMe();
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<User>();
  const [removing, setRemoving] = useState<User>();

  const members = useMembers(projectId);

  const columns: ColumnDef<User>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'email', header: 'Email'},
    {id: 'role', header: 'Role', accessorFn: member => roleName(roleInProject(member, projectId))},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: member}}) => {
        if (member.deletionTimestamp) {
          return <Spinner label="Removing" />;
        }
        const isMe = member.email === me?.email;
        const reason = isMe ? 'You cannot edit your own data and permissions' : NO_PERMISSION;
        return (
          <div className="flex justify-end gap-1">
            <RowAction
              id={`km-edit-member-${member.email}`}
              label="Edit member"
              icon={<Pencil />}
              allowed={!isMe && can('members', 'edit')}
              reason={reason}
              onClick={() => setEditing(member)}
            />
            <RowAction
              id={`km-delete-member-${member.email}`}
              label="Remove member"
              icon={<Trash2 />}
              allowed={!isMe && can('members', 'delete')}
              reason={reason}
              onClick={() => setRemoving(member)}
            />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <ListPage
        title="Members"
        actions={
          <PageAction
            id="km-add-member-top-btn"
            label="Add Member"
            icon={<Plus />}
            allowed={can('members', 'create')}
            onClick={() => setAdding(true)}
          />
        }
        data={members.data ?? []}
        columns={columns}
        getRowId={member => member.id ?? member.email ?? ''}
        loading={members.isPending}
        error={members.data ? undefined : members.error}
        onRetry={() => void members.refetch()}
        emptyMessage="No members available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <AddMemberDialog projectId={projectId} onClose={() => setAdding(false)} />}
      {editing && <EditMemberDialog projectId={projectId} member={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <RemoveMemberDialog projectId={projectId} member={removing} onClose={() => setRemoving(undefined)} />
      )}
    </>
  );
}

const addSchema = z.object({email: required.pipe(z.email('Invalid email')), role: required});

function AddMemberDialog({projectId, onClose}: {projectId: string; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const form = useForm({resolver: zodResolver(addSchema), defaultValues: {email: '', role: ''}, mode: 'onTouched'});
  const {errors} = form.formState;
  const add = useMutation({
    mutationFn: async ({email, role}: z.infer<typeof addSchema>) =>
      (
        await addUserToProject({
          path: {project_id: projectId},
          body: {email, projects: [{id: projectId, group: role}]},
          throwOnError: true,
        })
      ).data as User,
    onSuccess: member => {
      notify.success(`Added the ${member.email} member to the ${projectName} project`);
      void queryClient.invalidateQueries({queryKey: membersKey(projectId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Add Member"
      submitLabel="Add Member"
      submitId="km-add-member-dialog-add-btn"
      busy={add.isPending}
      onSubmit={form.handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      <Field label="Email" required error={errors.email?.message}>
        <Input id="km-add-member-dialog-email-input" type="email" autoComplete="off" {...form.register('email')} />
      </Field>
      <Controller
        control={form.control}
        name="role"
        render={({field}) => (
          <RoleField
            label="Role"
            roles={ROLES}
            value={field.value}
            onChange={field.onChange}
            error={errors.role?.message}
          />
        )}
      />
    </FormDialog>
  );
}

function EditMemberDialog(props: {projectId: string; member: User; onClose: () => void}): ReactNode {
  const {projectId, member, onClose} = props;
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const [role, setRole] = useState(roleInProject(member, projectId));
  const edit = useMutation({
    mutationFn: () => {
      const {id, name, email, creationTimestamp, deletionTimestamp} = member;
      return editUserInProject({
        path: {project_id: projectId, user_id: id!},
        body: {id, name, email, creationTimestamp, deletionTimestamp, projects: [{id: projectId, group: role}]},
        throwOnError: true,
      });
    },
    onSuccess: () => {
      notify.success(`Updated the ${member.name} member`);
      void queryClient.invalidateQueries({queryKey: membersKey(projectId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Edit Member"
      description={
        <>
          Edit <b>{member.name}</b> ({member.email}) of <b>{projectName}</b> project
        </>
      }
      submitLabel="Save Changes"
      submitId="km-edit-member-dialog-edit-btn"
      busy={edit.isPending}
      onSubmit={event => {
        event.preventDefault();
        edit.mutate();
      }}
      onClose={onClose}
    >
      <RoleField label="Role" roles={ROLES} value={role} onChange={setRole} />
    </FormDialog>
  );
}

function RemoveMemberDialog(props: {projectId: string; member: User; onClose: () => void}): ReactNode {
  const {projectId, member, onClose} = props;
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const remove = useMutation({
    mutationFn: () => deleteUserFromProject({path: {project_id: projectId, user_id: member.id!}, throwOnError: true}),
    onSuccess: () => {
      notify.success(`Removed the ${member.name} member from the ${projectName} project`);
      void queryClient.invalidateQueries({queryKey: membersKey(projectId)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Remove Member"
      description={
        <>
          Remove <b>{member.name}</b> from <b>{projectName}</b> project?
        </>
      }
      confirmLabel="Remove"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}
