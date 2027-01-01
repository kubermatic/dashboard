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

import {ListPage, StatusBadge, Switch, type ColumnDef} from '@kubermatic/ui-kit';
import {Copy, Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useMemo, useState, type ReactNode} from 'react';
import {deletePolicyTemplate, type PolicyTemplate, type PolicyTemplateSpec} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useUserSettings} from '@/data/me';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {DEFAULT_POLICY_HINT, ENFORCED_POLICY_HINT, patchPolicyTemplate, templatesKey, usePolicyTemplates} from './data';
import {TemplateDialog} from './template-dialog';

const GLOBAL_IN_PROJECT = 'Global policy templates cannot be modified from a project';

type OpenDialog = {name: 'add'} | {name: 'edit' | 'copy' | 'delete'; template: PolicyTemplate};

/** The policy templates of a project, or all global ones when there is no project. */
export function PolicyTemplates({projectId}: {projectId?: string}): ReactNode {
  const queryClient = useQueryClient();
  const can = usePermission(projectId ?? '');
  const mayCreate = can('kyvernopolicies', 'create');
  const mayEdit = can('kyvernopolicies', 'edit');
  const mayDelete = can('kyvernopolicies', 'delete');
  const {itemsPerPage} = useUserSettings();
  const templates = usePolicyTemplates(projectId);
  const [dialog, setDialog] = useState<OpenDialog>();
  const close = (): void => setDialog(undefined);

  const {mutate: patch} = useMutation({
    mutationFn: patchPolicyTemplate,
    // Shows the change at once, so that a second one is based on it.
    onMutate: async changed => {
      await queryClient.cancelQueries({queryKey: templatesKey(projectId)});
      queryClient.setQueryData<PolicyTemplate[]>(templatesKey(projectId), all =>
        all?.map(template => (template.name === changed.name ? changed : template)),
      );
    },
    onSuccess: (_, {name}) => notify.success(`Updated the ${name} policy template.`),
    onSettled: () => queryClient.invalidateQueries({queryKey: templatesKey(projectId)}),
  });

  // Memoized, because new cell functions create new switches, which lose the focus.
  const columns = useMemo((): ColumnDef<PolicyTemplate>[] => {
    const isForeign = ({spec}: PolicyTemplate): boolean => !!projectId && spec?.visibility === 'Global';
    const toggle = (template: PolicyTemplate, change: PolicyTemplateSpec): void =>
      patch({...template, spec: {...template.spec, ...change}});
    const status: ColumnDef<PolicyTemplate> = {
      id: 'status',
      header: 'Status',
      accessorFn: ({spec}) => (spec?.enforced || spec?.default ? 'Active' : 'Inactive'),
      cell: ({getValue}) => (
        <StatusBadge tone={getValue() === 'Active' ? 'success' : 'neutral'}>{String(getValue())}</StatusBadge>
      ),
    };

    return [
      ...(projectId ? [status] : []),
      {accessorKey: 'name', header: 'Name'},
      {
        id: 'default',
        header: () => <span title={DEFAULT_POLICY_HINT}>Default</span>,
        enableSorting: false,
        cell: ({row: {original: template}}) => {
          const locked = !mayEdit || isForeign(template);
          const reason = locked
            ? 'You do not have permission to edit this policy'
            : template.spec?.enforced
              ? 'Enforced policies cannot be set as default'
              : undefined;
          return (
            <Switch
              aria-label={`Default ${template.name}`}
              title={reason}
              checked={!!template.spec?.default}
              disabled={!!reason}
              onCheckedChange={checked => toggle(template, {default: checked})}
            />
          );
        },
      },
      {
        id: 'enforced',
        header: () => <span title={ENFORCED_POLICY_HINT}>Enforce</span>,
        enableSorting: false,
        cell: ({row: {original: template}}) => (
          <Switch
            aria-label={`Enforce ${template.name}`}
            checked={!!template.spec?.enforced}
            disabled={!mayEdit || isForeign(template)}
            onCheckedChange={checked => toggle(template, {enforced: checked})}
          />
        ),
      },
      {id: 'category', header: 'Category', accessorFn: ({spec}) => spec?.category},
      {id: 'scope', header: 'Scope', accessorFn: ({spec}) => spec?.visibility},
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: ({row: {original: template}}) => (
          <div className="flex justify-end gap-1">
            {isForeign(template) && (
              <RowAction
                label="Create a copy of this template in the current project"
                icon={<Copy />}
                allowed={mayCreate}
                onClick={() => setDialog({name: 'copy', template})}
              />
            )}
            <RowAction
              label="Edit Policy Template"
              icon={<Pencil />}
              allowed={mayEdit && !isForeign(template)}
              reason={mayEdit ? GLOBAL_IN_PROJECT : NO_PERMISSION}
              onClick={() => setDialog({name: 'edit', template})}
            />
            <RowAction
              label="Delete Policy Template"
              icon={<Trash2 />}
              allowed={mayDelete && !isForeign(template)}
              reason={mayDelete ? GLOBAL_IN_PROJECT : NO_PERMISSION}
              onClick={() => setDialog({name: 'delete', template})}
            />
          </div>
        ),
      },
    ];
  }, [projectId, mayCreate, mayEdit, mayDelete, patch]);

  return (
    <>
      <ListPage
        title="Policy Templates"
        actions={
          <PageAction
            label="Create Policy Template"
            icon={<Plus />}
            allowed={mayCreate}
            onClick={() => setDialog({name: 'add'})}
          />
        }
        data={templates.data ?? []}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={templates.isPending}
        error={templates.data ? undefined : templates.error}
        onRetry={() => void templates.refetch()}
        emptyMessage="No policy templates are available"
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {dialog?.name === 'add' && <TemplateDialog mode="add" projectId={projectId} onClose={close} />}
      {(dialog?.name === 'edit' || dialog?.name === 'copy') && (
        <TemplateDialog mode={dialog.name} template={dialog.template} projectId={projectId} onClose={close} />
      )}
      {dialog?.name === 'delete' && (
        <DeleteDialog
          title="Delete Policy Template"
          description={
            <>
              Delete <b>{dialog.template.name}</b> policy template permanently?
            </>
          }
          onDelete={() =>
            deletePolicyTemplate({
              path: {template_name: dialog.template.name!},
              query: projectId ? {project_id: projectId} : undefined,
              throwOnError: true,
            })
          }
          success={`Deleting the ${dialog.template.name} policy template`}
          invalidate={[templatesKey(projectId)]}
          onClose={close}
        />
      )}
    </>
  );
}
