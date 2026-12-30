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
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createConstraint,
  deleteConstraint,
  listConstraints,
  patchConstraint,
  type Cluster,
  type Constraint,
  type ConstraintBody,
  type ConstraintSpec,
  type Violation,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {Filter, SelectField, TextField, toOptions, YamlFormField} from '@/components/form-fields';
import {fromYaml, toYaml, yamlText} from '@/components/yaml-field';
import {useUserSettings} from '@/data/me';
import {useKinds} from '@/features/admin/opa/default-constraints';
import {replacePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {displayName, required} from '@/lib/validation';
import {OPA_NOT_READY, useOpaReady} from './ready';

const constraintsKey = (projectId: string, clusterId: string): string[] => [
  'cluster-constraints',
  projectId,
  clusterId,
];

/** Administrators add these to all clusters. */
const isDefault = ({labels}: Constraint): boolean => 'default' in (labels ?? {});

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** OPA constraints of a cluster. */
export function ClusterConstraints({projectId, cluster}: Props): ReactNode {
  const clusterId = cluster.id!;
  const path = {project_id: projectId, cluster_id: clusterId};
  const canEdit = usePermission(projectId)('clusters', 'edit');
  const {itemsPerPage} = useUserSettings();
  const ready = useOpaReady(projectId, cluster);
  const kinds = useKinds();
  const [kind, setKind] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Constraint>();
  const [deleting, setDeleting] = useState<Constraint>();
  const [shown, setShown] = useState<string>();

  const constraints = useQuery({
    queryKey: constraintsKey(projectId, clusterId),
    queryFn: async ({signal}) =>
      ((await listConstraints({path, signal, throwOnError: true})).data ?? []) as Constraint[],
    refetchInterval: POLL.normal,
    enabled: ready,
  });

  const columns: ColumnDef<Constraint>[] = [
    {
      accessorKey: 'name',
      header: 'Constraint Name',
      cell: ({row: {original: constraint}}) => (
        <div className="flex flex-col items-start gap-1">
          <span>
            {constraint.name} {isDefault(constraint) && <Badge variant="secondary">Admin Constraint</Badge>}
          </span>
          {constraint.spec?.disabled && (
            <span className="text-xs text-muted-foreground">Constraint is disabled by your admin</span>
          )}
        </div>
      ),
    },
    {id: 'template', header: 'Constraint Template', accessorFn: ({spec}) => spec?.constraintType},
    {
      id: 'match',
      header: 'Match',
      enableSorting: false,
      accessorFn: ({spec}) => spec?.match?.kinds?.flatMap(({kinds: names}) => names ?? []).join(', '),
    },
    {
      id: 'violations',
      header: 'Violations',
      accessorFn: ({status}) => status?.violations?.length ?? 0,
      cell: ({row: {original: constraint}, getValue}) => {
        const count = getValue<number>();
        return count === 0 || constraint.spec?.disabled ? (
          count
        ) : (
          <Button
            variant="link"
            size="sm"
            aria-label={`Show ${count} violations of ${constraint.name}`}
            onClick={() => setShown(constraint.name)}
          >
            {count}
          </Button>
        );
      },
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: constraint}}) => {
        const common = {
          allowed: canEdit && !isDefault(constraint),
          reason: canEdit ? 'Admin constraints cannot be changed.' : NO_PERMISSION,
        };
        return (
          <div className="flex justify-end gap-1">
            <RowAction {...common} label="Edit Constraint" icon={<Pencil />} onClick={() => setEditing(constraint)} />
            <RowAction
              {...common}
              id={`km-constraint-delete-btn-${constraint.name}`}
              label="Delete Constraint"
              icon={<Trash2 />}
              onClick={() => setDeleting(constraint)}
            />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <DataTable
        caption="OPA Constraints"
        toolbar={
          <>
            <Filter
              label="Constraint Template"
              value={kind}
              onChange={setKind}
              options={toOptions(kinds.map(({value}) => value))}
            />
            <PageAction
              id="km-add-constraint-btn"
              label="Add Constraint"
              icon={<Plus />}
              allowed={ready && canEdit}
              reason={canEdit ? OPA_NOT_READY : NO_PERMISSION}
              onClick={() => setAdding(true)}
            />
          </>
        }
        data={(constraints.data ?? []).filter(({spec}) => !kind || spec?.constraintType === kind)}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={constraints.isPending}
        error={constraints.data ? undefined : constraints.error}
        onRetry={() => void constraints.refetch()}
        emptyMessage="No constraints available."
        enableSearch={false}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {(adding || editing) && (
        <ConstraintDialog
          projectId={projectId}
          cluster={cluster}
          constraint={editing}
          onClose={() => {
            setAdding(false);
            setEditing(undefined);
          }}
        />
      )}
      {shown && (
        <ViolationsDialog
          name={shown}
          violations={constraints.data?.find(({name}) => name === shown)?.status?.violations ?? []}
          onClose={() => setShown(undefined)}
        />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Constraint"
          description={
            <>
              Delete <b>{deleting.name}</b> OPA constraint of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() => deleteConstraint({path: {...path, constraint_name: deleting.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${deleting.name} constraint`}
          invalidate={[constraintsKey(projectId, clusterId)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

const VIOLATION_COLUMNS: ColumnDef<Violation>[] = [
  {accessorKey: 'name', header: 'Name'},
  {accessorKey: 'namespace', header: 'Namespace'},
  {accessorKey: 'enforcementAction', header: 'Enforcement Action'},
  {accessorKey: 'kind', header: 'Kind'},
  {
    accessorKey: 'message',
    header: 'Message',
    cell: ({getValue}) => <span className="whitespace-normal">{getValue<string>()}</span>,
  },
];

function ViolationsDialog(props: {name: string; violations: Violation[]; onClose: () => void}): ReactNode {
  const {itemsPerPage} = useUserSettings();
  return (
    <Dialog open onOpenChange={open => !open && props.onClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Violations of {props.name}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DataTable
            caption="Violations"
            data={props.violations}
            columns={VIOLATION_COLUMNS}
            emptyMessage="No violations available."
            enableSearch={false}
            initialSorting={[{id: 'name', desc: false}]}
            pageSize={itemsPerPage}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

const schema = z.object({name: displayName, constraintType: required, spec: yamlText});

interface ConstraintDialogProps extends Props {
  /** The one to edit. Without it, a new one is added. */
  constraint?: Constraint;
  onClose: () => void;
}

function ConstraintDialog({projectId, cluster, constraint, onClose}: ConstraintDialogProps): ReactNode {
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
    mutationFn: async ({name, constraintType, spec: yaml}: z.infer<typeof schema>): Promise<unknown> => {
      const path = {project_id: projectId, cluster_id: cluster.id!};
      const spec = {...fromYaml<ConstraintSpec>(yaml), constraintType};
      return constraint
        ? patchConstraint({
            path: {...path, constraint_name: name},
            body: {name, spec: replacePatch(spec, constraint.spec)},
            throwOnError: true,
          })
        : // The generated type spells it "Spec", because the field has no JSON name in Go.
          createConstraint({path, body: {name, spec} as ConstraintBody, throwOnError: true});
    },
    onSuccess: (_, {name}) => {
      notify.success(`${constraint ? 'Updated' : 'Created'} the ${name} constraint`);
      void queryClient.invalidateQueries({queryKey: constraintsKey(projectId, cluster.id!)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={constraint ? 'Edit Constraint' : 'Add Constraint'}
      description={
        constraint && (
          <>
            Edit <b>{constraint.name}</b> OPA constraint of <b>{cluster.name}</b> cluster
          </>
        )
      }
      submitLabel={constraint ? 'Save Changes' : 'Add Constraint'}
      submitId="km-constraint-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!constraint && (
        <TextField control={control} name="name" id="km-constraint-name-input" label="Constraint Name" required />
      )}
      <SelectField
        control={control}
        name="constraintType"
        id="km-constraint-template-select"
        label="Constraint Template"
        required
        disabled={!!constraint}
        options={kinds}
      />
      <YamlFormField control={control} name="spec" label="Spec" />
    </FormDialog>
  );
}
