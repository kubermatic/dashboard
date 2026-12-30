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

import {Badge, Button, DataTable, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, ToggleLeft, ToggleRight, Trash2} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createDefaultConstraint,
  deleteDefaultConstraint,
  listDefaultConstraint,
  patchDefaultConstraint,
  type Constraint,
  type ConstraintBody,
  type ConstraintSpec,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {Filter, SelectField, TextField, YamlFormField, type Option} from '@/components/form-fields';
import {ProviderLogo} from '@/components/logos';
import {fromYaml, toYaml, yamlText} from '@/components/yaml-field';
import {useUserSettings} from '@/data/me';
import {replacePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';
import {displayName, required} from '@/lib/validation';
import {useConstraintTemplates} from './constraint-templates';

const DEFAULT_CONSTRAINTS = ['default-constraints'];

/** Constraints refer to a template by its kind. */
export function useKinds(): Option[] {
  return (useConstraintTemplates().data ?? [])
    .map(({name = '', spec}) => ({label: name, value: spec?.crd?.spec?.names?.kind ?? ''}))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

const isOn = ({spec}: Constraint): boolean => !spec?.disabled;

export function DefaultConstraints(): ReactNode {
  const queryClient = useQueryClient();
  const {itemsPerPage} = useUserSettings();
  const kinds = useKinds();
  const [kind, setKind] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Constraint>();
  const [removing, setRemoving] = useState<Constraint>();

  const constraints = useQuery({
    queryKey: DEFAULT_CONSTRAINTS,
    queryFn: async ({signal}) =>
      ((await listDefaultConstraint({signal, throwOnError: true})).data ?? []) as Constraint[],
    refetchInterval: POLL.normal,
  });

  const toggle = useMutation({
    mutationFn: (constraint: Constraint) =>
      patchDefaultConstraint({
        path: {constraint_name: constraint.name ?? ''},
        body: {...constraint, spec: {...constraint.spec, disabled: isOn(constraint)}},
        throwOnError: true,
      }),
    onSuccess: ({data}) => {
      notify.success(`Updated the ${data?.name} default constraint`);
      void queryClient.invalidateQueries({queryKey: DEFAULT_CONSTRAINTS});
    },
  });

  const columns: ColumnDef<Constraint>[] = [
    {accessorKey: 'name', header: 'Constraint Name'},
    {id: 'template', header: 'Constraint Template', accessorFn: constraint => constraint.spec?.constraintType},
    {
      id: 'match',
      header: 'Match',
      accessorFn: constraint => constraint.spec?.match?.kinds?.flatMap(({kinds}) => kinds ?? []).join(', '),
    },
    ...(edition.isEnterprise
      ? ([
          {
            id: 'appliesTo',
            header: 'Applies To',
            enableSorting: false,
            cell: ({row}) => <AppliesTo spec={row.original.spec} />,
          },
          {
            id: 'status',
            header: 'On/Off',
            accessorFn: isOn,
            cell: ({row: {original: constraint}}) => (
              <RowAction
                label={`Turn ${isOn(constraint) ? 'off' : 'on'}. Turning off a default constraint disables and hides the constraint for all the user clusters it is applied to.`}
                icon={isOn(constraint) ? <ToggleRight /> : <ToggleLeft className="text-muted-foreground" />}
                allowed={!toggle.isPending}
                reason="Saving"
                onClick={() => toggle.mutate(constraint)}
              />
            ),
          },
        ] satisfies ColumnDef<Constraint>[])
      : []),
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: constraint}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit default constraint" icon={<Pencil />} allowed onClick={() => setEditing(constraint)} />
          <RowAction
            label="Delete default constraint"
            icon={<Trash2 />}
            allowed
            onClick={() => setRemoving(constraint)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Default Constraints"
        toolbar={
          <>
            <Filter label="Constraint Template" value={kind} onChange={setKind} options={kinds} />
            <PageAction
              id="km-add-constraint-btn"
              label="Add Default Constraint"
              icon={<Plus />}
              allowed
              onClick={() => setAdding(true)}
            />
          </>
        }
        data={(constraints.data ?? []).filter(({spec}) => !kind || spec?.constraintType === kind)}
        columns={columns}
        getRowId={constraint => constraint.name ?? ''}
        loading={constraints.isPending}
        error={constraints.data ? undefined : constraints.error}
        onRetry={() => void constraints.refetch()}
        emptyMessage="No default constraints available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <ConstraintDialog onClose={() => setAdding(false)} />}
      {editing && <ConstraintDialog constraint={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Default Constraint"
          description={
            <>
              Delete <b>{removing.name}</b> default constraint permanently?
            </>
          }
          onDelete={() => deleteDefaultConstraint({path: {constraint_name: removing.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${removing.name} default constraint`}
          invalidate={[DEFAULT_CONSTRAINTS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

const SHOWN_PROVIDERS = 3;

/** The clusters that a constraint is for: by provider, and by label. */
function AppliesTo({spec}: {spec?: ConstraintSpec}): ReactNode {
  const [showAll, setShowAll] = useState(false);
  const providers = spec?.selector?.providers ?? [];
  const labels = Object.entries(spec?.selector?.labelSelector?.matchLabels ?? {});
  if (providers.length === 0 && labels.length === 0) {
    return 'All';
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      {providers.slice(0, showAll ? undefined : SHOWN_PROVIDERS).map(provider => (
        <Badge key={provider} variant="secondary">
          <ProviderLogo provider={provider} className="h-4 w-16 object-center" />
        </Badge>
      ))}
      {providers.length > SHOWN_PROVIDERS && (
        <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show less' : `+${providers.length - SHOWN_PROVIDERS} more`}
        </Button>
      )}
      {labels.map(([key, value]) => (
        <Badge key={key} variant="outline">
          {key}: {value}
        </Badge>
      ))}
    </div>
  );
}

const schema = z.object({name: displayName, constraintType: required, spec: yamlText});

/** Edits the given default constraint, or adds a new one. */
function ConstraintDialog({constraint, onClose}: {constraint?: Constraint; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const kinds = useKinds();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: constraint?.name ?? '',
      constraintType: constraint?.spec?.constraintType ?? '',
      spec: toYaml(constraint?.spec),
    },
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: async ({name, constraintType, spec: yaml}: z.infer<typeof schema>) => {
      const spec = {...fromYaml<ConstraintSpec>(yaml), constraintType};
      return constraint
        ? patchDefaultConstraint({
            path: {constraint_name: name},
            body: {name, spec: replacePatch(spec, constraint.spec)},
            throwOnError: true,
          })
        : // The generated type spells it "Spec", because the field has no JSON name in Go.
          createDefaultConstraint({body: {name, spec} as ConstraintBody, throwOnError: true});
    },
    onSuccess: ({data}) => {
      notify.success(`${constraint ? 'Updated' : 'Created'} the ${data?.name} default constraint`);
      void queryClient.invalidateQueries({queryKey: DEFAULT_CONSTRAINTS});
      onClose();
    },
  });

  return (
    <FormDialog
      title={constraint ? 'Edit Default Constraint' : 'Add Default Constraint'}
      description={
        constraint && (
          <>
            Edit <b>{constraint.name}</b> default constraint
          </>
        )
      }
      submitLabel={constraint ? 'Save Changes' : 'Add Default Constraint'}
      submitId="km-default-constraint-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!constraint && <TextField control={control} name="name" label="Constraint Name" required />}
      <SelectField
        control={control}
        name="constraintType"
        label="Constraint Template"
        required
        disabled={!!constraint}
        options={kinds}
      />
      <YamlFormField control={control} name="spec" label="Spec" />
    </FormDialog>
  );
}
