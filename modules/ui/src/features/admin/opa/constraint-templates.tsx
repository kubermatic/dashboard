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

import {Alert, DataTable, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient, type UseQueryResult} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createConstraintTemplate,
  deleteConstraintTemplate,
  listConstraintTemplates,
  patchConstraintTemplate,
  type ConstraintTemplate,
  type ConstraintTemplateSpec,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {YamlFormField} from '@/components/form-fields';
import {fromYaml, requiredYaml, toYaml} from '@/components/yaml-field';
import {useUserSettings} from '@/data/me';
import {replacePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';

const CONSTRAINT_TEMPLATES = ['constraint-templates'];

export function useConstraintTemplates(): UseQueryResult<ConstraintTemplate[]> {
  return useQuery({
    queryKey: CONSTRAINT_TEMPLATES,
    queryFn: async ({signal}) =>
      ((await listConstraintTemplates({signal, throwOnError: true})).data ?? []) as ConstraintTemplate[],
    refetchInterval: POLL.normal,
  });
}

export function ConstraintTemplates(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const templates = useConstraintTemplates();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ConstraintTemplate>();
  const [removing, setRemoving] = useState<ConstraintTemplate>();

  const columns: ColumnDef<ConstraintTemplate>[] = [
    {accessorKey: 'name', header: 'Template Name'},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: template}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit constraint template" icon={<Pencil />} allowed onClick={() => setEditing(template)} />
          <RowAction
            id={`km-constraint-template-delete-btn-${template.name}`}
            label="Delete constraint template"
            icon={<Trash2 />}
            allowed
            onClick={() => setRemoving(template)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Constraint Templates"
        toolbar={
          <PageAction
            id="km-add-constraint-template-btn"
            label="Add Constraint Template"
            icon={<Plus />}
            allowed
            onClick={() => setAdding(true)}
          />
        }
        data={templates.data ?? []}
        columns={columns}
        getRowId={template => template.name ?? ''}
        loading={templates.isPending}
        error={templates.data ? undefined : templates.error}
        onRetry={() => void templates.refetch()}
        emptyMessage="No constraint templates available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <TemplateDialog onClose={() => setAdding(false)} />}
      {editing && <TemplateDialog template={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Constraint Template"
          description={
            <>
              Delete <b>{removing.name}</b> constraint template permanently?
            </>
          }
          onDelete={() => deleteConstraintTemplate({path: {ct_name: removing.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${removing.name} constraint template`}
          invalidate={[CONSTRAINT_TEMPLATES]}
          onClose={() => setRemoving(undefined)}
        >
          <Alert tone="warning">
            Deleting this constraint template will cause all constraints related to it to be deleted as well.
          </Alert>
        </DeleteDialog>
      )}
    </>
  );
}

const schema = z.object({spec: requiredYaml});

/** Edits the given constraint template, or adds a new one. */
function TemplateDialog({template, onClose}: {template?: ConstraintTemplate; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {spec: toYaml(template?.spec)},
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: async (values: z.infer<typeof schema>) => {
      const spec = fromYaml<ConstraintTemplateSpec>(values.spec) ?? {};
      const name = spec.crd?.spec?.names?.kind?.toLowerCase() ?? '';
      if (template) {
        const path = {ct_name: template.name ?? ''};
        return patchConstraintTemplate({
          path,
          body: {name, spec: replacePatch(spec, template.spec)},
          throwOnError: true,
        });
      }
      return createConstraintTemplate({body: {name, spec}, throwOnError: true});
    },
    onSuccess: ({data}) => {
      notify.success(`${template ? 'Updated' : 'Created'} the ${data?.name} constraint template`);
      void queryClient.invalidateQueries({queryKey: CONSTRAINT_TEMPLATES});
      onClose();
    },
  });

  return (
    <FormDialog
      title={template ? 'Edit Constraint Template' : 'Add Constraint Template'}
      description={
        template && (
          <>
            Edit <b>{template.name}</b> constraint template
          </>
        )
      }
      submitLabel={template ? 'Save Changes' : 'Add Constraint Template'}
      submitId="km-constraint-template-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <YamlFormField control={control} name="spec" label="Spec" required />
    </FormDialog>
  );
}
