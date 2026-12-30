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

import {Badge, DataTable, Section, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createRuleGroup,
  deleteRuleGroup,
  listRuleGroups,
  updateRuleGroup,
  type Cluster,
  type RuleGroup as ApiRuleGroup,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {Filter, SelectField, toOptions, YamlFormField} from '@/components/form-fields';
import {fromYaml, requiredYaml} from '@/components/yaml-field';
import {useUserSettings} from '@/data/me';
import {decodeBase64, encodeBase64} from '@/lib/base64';
import {notify} from '@/lib/notify';
import {NO_PERMISSION} from '@/lib/permissions';
import {required} from '@/lib/validation';

/** The generated type describes `data` as a list of numbers, but Go sends bytes as base64. */
interface RuleGroup extends Omit<ApiRuleGroup, 'data'> {
  data?: string;
}

const TYPES = ['Metrics', 'Logs'];
const ruleGroupsKey = (projectId: string, clusterId: string): string[] => ['rule-groups', projectId, clusterId];

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Recording and alerting rules of a cluster. */
export function RuleGroups({
  projectId,
  cluster,
  ready,
  canEdit,
}: Props & {ready: boolean; canEdit: boolean}): ReactNode {
  const path = {project_id: projectId, cluster_id: cluster.id!};
  const {itemsPerPage} = useUserSettings();
  const [type, setType] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RuleGroup>();
  const [deleting, setDeleting] = useState<RuleGroup>();

  const groups = useQuery({
    queryKey: ruleGroupsKey(projectId, cluster.id!),
    queryFn: async ({signal}) =>
      ((await listRuleGroups({path, signal, throwOnError: true})).data ?? []) as unknown as RuleGroup[],
    refetchInterval: POLL.normal,
    enabled: ready,
  });

  const columns: ColumnDef<RuleGroup>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: group}}) => (
        <>
          {group.name} {group.isDefault && <Badge variant="secondary">Admin Rule Group</Badge>}
        </>
      ),
    },
    {accessorKey: 'type', header: 'Type'},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: group}}) => {
        const common = {
          allowed: canEdit && !group.isDefault,
          reason: canEdit ? 'Admin rule groups cannot be changed.' : NO_PERMISSION,
        };
        return (
          <div className="flex justify-end gap-1">
            <RowAction {...common} label="Edit Rule Group" icon={<Pencil />} onClick={() => setEditing(group)} />
            <RowAction {...common} label="Delete Rule Group" icon={<Trash2 />} onClick={() => setDeleting(group)} />
          </div>
        );
      },
    },
  ];

  return (
    <Section title="Recording & Alerting Rules">
      <DataTable
        caption="Rule Groups"
        toolbar={
          <>
            <Filter label="Type" value={type} onChange={setType} options={toOptions(TYPES)} />
            <PageAction
              label="Add Rule Group"
              icon={<Plus />}
              allowed={ready && canEdit}
              reason={canEdit ? 'The cluster is not running.' : NO_PERMISSION}
              onClick={() => setAdding(true)}
            />
          </>
        }
        data={(groups.data ?? []).filter(group => !type || group.type === type)}
        columns={columns}
        getRowId={({name}) => name ?? ''}
        loading={groups.isPending}
        error={groups.data ? undefined : groups.error}
        onRetry={() => void groups.refetch()}
        emptyMessage="No rule groups available."
        enableSearch={false}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {(adding || editing) && (
        <RuleGroupDialog
          projectId={projectId}
          cluster={cluster}
          group={editing}
          onClose={() => {
            setAdding(false);
            setEditing(undefined);
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Rule Group"
          description={
            <>
              Delete <b>{deleting.name}</b> recording and alerting rule group of <b>{cluster.name}</b> cluster
              permanently?
            </>
          }
          onDelete={() => deleteRuleGroup({path: {...path, rulegroup_id: deleting.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${deleting.name} Rule Group`}
          invalidate={[ruleGroupsKey(projectId, cluster.id!)]}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </Section>
  );
}

// The API takes the name from the data, so a rule group without one cannot be created.
const hasName = (yaml: string): boolean => {
  try {
    return !!fromYaml<{name?: string}>(yaml)?.name;
  } catch {
    return true; // reported as invalid YAML
  }
};

const schema = z.object({
  type: required,
  data: requiredYaml.refine(hasName, 'The rule group needs a name.'),
});

function RuleGroupDialog(props: Props & {group?: RuleGroup; onClose: () => void}): ReactNode {
  const {projectId, cluster, group, onClose} = props;
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {type: group?.type ?? '', data: group?.data ? decodeBase64(group.data) : ''},
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: async ({type, data}: z.infer<typeof schema>): Promise<string> => {
      const name = group?.name ?? fromYaml<{name?: string}>(data)?.name ?? '';
      const path = {project_id: projectId, cluster_id: cluster.id!};
      const body = {name, data: encodeBase64(data), type} as unknown as ApiRuleGroup;
      if (group) {
        await updateRuleGroup({path: {...path, rulegroup_id: name}, body, throwOnError: true});
        return `Updated the ${name} Rule Group`;
      }
      await createRuleGroup({path, body, throwOnError: true});
      return `Created the ${name} Rule Group`;
    },
    onSuccess: message => {
      notify.success(message);
      void queryClient.invalidateQueries({queryKey: ruleGroupsKey(projectId, cluster.id!)});
      onClose();
    },
  });
  return (
    <FormDialog
      title={group ? 'Edit Rule Group' : 'Add Rule Group'}
      description={
        group && (
          <>
            Edit <b>{group.name}</b> recording and alerting rule group of <b>{cluster.name}</b> cluster
          </>
        )
      }
      submitLabel={group ? 'Save Changes' : 'Add Rule Group'}
      submitId="km-rule-group-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <SelectField control={control} name="type" label="Type" required options={toOptions(TYPES)} />
      <YamlFormField control={control} name="data" label="Data" required />
    </FormDialog>
  );
}
