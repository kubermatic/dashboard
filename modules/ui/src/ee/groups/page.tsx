//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {ConfirmDialog, Field, Input, ListPage, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createGroupProjectBinding,
  deleteGroupProjectBinding,
  patchGroupProjectBinding,
  type GroupProjectBinding,
} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {EDITOR, OWNER, RoleField, VIEWER} from '@/components/role-field';
import {useUserSettings} from '@/data/me';
import {useProject, useProjectId} from '@/data/projects';
import {notify} from '@/lib/notify';
import {roleName, usePermission} from '@/lib/permissions';
import {displayName, required} from '@/lib/validation';
import {groupsKey, useGroups} from './names';

export function GroupsPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GroupProjectBinding>();
  const [removing, setRemoving] = useState<GroupProjectBinding>();

  const groups = useGroups(projectId);

  // Groups are members too, so the permissions of the members view apply.
  const columns: ColumnDef<GroupProjectBinding>[] = [
    {accessorKey: 'group', header: 'Group'},
    {id: 'role', header: 'Role', accessorFn: binding => roleName(binding.role)},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: binding}}) => (
        <div className="flex justify-end gap-1">
          <RowAction
            label="Edit group"
            icon={<Pencil />}
            allowed={can('members', 'edit')}
            onClick={() => setEditing(binding)}
          />
          <RowAction
            label="Remove group"
            icon={<Trash2 />}
            allowed={can('members', 'delete')}
            onClick={() => setRemoving(binding)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Groups"
        actions={
          <PageAction
            id="km-add-group-btn"
            label="Add Group"
            icon={<Plus />}
            allowed={can('members', 'create')}
            onClick={() => setAdding(true)}
          />
        }
        data={groups.data ?? []}
        columns={columns}
        getRowId={binding => binding.name ?? ''}
        loading={groups.isPending}
        error={groups.data ? undefined : groups.error}
        onRetry={() => void groups.refetch()}
        emptyMessage="No groups available."
        initialSorting={[{id: 'group', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <GroupDialog projectId={projectId} onClose={() => setAdding(false)} />}
      {editing && <GroupDialog projectId={projectId} binding={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <RemoveGroupDialog projectId={projectId} binding={removing} onClose={() => setRemoving(undefined)} />
      )}
    </>
  );
}

const schema = z.object({group: displayName, role: required});

interface GroupDialogProps {
  projectId: string;
  binding?: GroupProjectBinding;
  onClose: () => void;
}

/** Edits the given group binding, or adds a new one. */
function GroupDialog({projectId, binding, onClose}: GroupDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const title = binding ? 'Edit Group' : 'Add Group';
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {group: binding?.group ?? '', role: binding?.role ?? ''},
    mode: 'onTouched',
  });
  const {errors} = form.formState;

  const save = useMutation({
    mutationFn: async (body: z.infer<typeof schema>): Promise<string> => {
      const path = {project_id: projectId};
      if (binding) {
        await patchGroupProjectBinding({path: {...path, binding_name: binding.name!}, body, throwOnError: true});
        return `Updated the ${body.group} group`;
      }
      await createGroupProjectBinding({path, body, throwOnError: true});
      return `Added the ${body.group} group to the ${projectName} project`;
    },
    onSuccess: message => {
      notify.success(message);
      void queryClient.invalidateQueries({queryKey: groupsKey(projectId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={title}
      submitLabel={binding ? 'Save Changes' : title}
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <Field label="Group" required error={errors.group?.message}>
        <Input autoComplete="off" readOnly={!!binding} {...form.register('group')} />
      </Field>
      <Controller
        control={form.control}
        name="role"
        render={({field}) => (
          <RoleField
            label="Role"
            roles={[OWNER, EDITOR, VIEWER]}
            value={field.value}
            onChange={field.onChange}
            error={errors.role?.message}
          />
        )}
      />
    </FormDialog>
  );
}

function RemoveGroupDialog({projectId, binding, onClose}: Required<GroupDialogProps>): ReactNode {
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const remove = useMutation({
    mutationFn: () =>
      deleteGroupProjectBinding({path: {project_id: projectId, binding_name: binding.name!}, throwOnError: true}),
    onSuccess: () => {
      notify.success(`Removed the ${binding.group} group from the ${projectName} project`);
      void queryClient.invalidateQueries({queryKey: groupsKey(projectId)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Remove Group"
      description={
        <>
          Remove <b>{binding.group}</b> group from <b>{projectName}</b> project?
        </>
      }
      confirmLabel="Remove"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}
