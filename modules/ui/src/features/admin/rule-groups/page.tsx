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

import {ListPage, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createAdminRuleGroup,
  deleteAdminRuleGroup,
  listAdminRuleGroups,
  updateAdminRuleGroup,
  type RuleGroup as ApiRuleGroup,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {Filter, SelectField, toOptions, YamlFormField} from '@/components/form-fields';
import {fromYaml, ruleGroupYaml} from '@/components/yaml-field';
import {useSeedNames} from '@/data/datacenters';
import {useUserSettings} from '@/data/me';
import {decodeBase64, encodeBase64} from '@/lib/base64';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';

/** The generated type describes `data` as a list of numbers, but Go sends bytes as base64. */
interface RuleGroup extends Omit<ApiRuleGroup, 'data'> {
  seed: string;
  data?: string;
}

const RULE_GROUPS = ['admin-rule-groups'];
const TYPES = ['Metrics', 'Logs'];

export function RuleGroupsPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const seeds = useSeedNames();
  const [seed, setSeed] = useState('');
  const [type, setType] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<RuleGroup>();
  const [removing, setRemoving] = useState<RuleGroup>();

  const groups = useQuery({
    queryKey: [...RULE_GROUPS, seeds.data],
    queryFn: async ({signal}) => {
      const names = seeds.data ?? [];
      const lists = await Promise.allSettled(
        names.map(async name => {
          const {data} = await listAdminRuleGroups({path: {seed_name: name}, signal, throwOnError: true});
          return ((data ?? []) as unknown as Omit<RuleGroup, 'seed'>[]).map(group => ({...group, seed: name}));
        }),
      );
      // Seeds without monitoring answer with an error. They must not hide the others.
      const failures = lists.filter(list => list.status === 'rejected');
      if (failures[0] && failures.length === lists.length) {
        throw failures[0].reason;
      }
      return {
        groups: lists.flatMap(list => (list.status === 'fulfilled' ? list.value : [])),
        failedSeeds: names.filter((_, i) => lists[i]?.status === 'rejected'),
      };
    },
    enabled: !!seeds.data,
    refetchInterval: POLL.normal,
  });

  const {groups: all = [], failedSeeds = []} = groups.data ?? {};

  const columns: ColumnDef<RuleGroup>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'type', header: 'Type'},
    {accessorKey: 'seed', header: 'Seed'},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: group}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit rule group" icon={<Pencil />} allowed onClick={() => setEditing(group)} />
          <RowAction label="Delete rule group" icon={<Trash2 />} allowed onClick={() => setRemoving(group)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="MLA Rule Groups"
        description={
          failedSeeds.length > 0 && `The rule groups of these seeds could not be loaded: ${failedSeeds.join(', ')}`
        }
        actions={<PageAction label="Add Rule Group" icon={<Plus />} allowed onClick={() => setAdding(true)} />}
        toolbar={
          <>
            <Filter label="Seed" value={seed} onChange={setSeed} options={toOptions(seeds.data ?? [])} />
            <Filter label="Type" value={type} onChange={setType} options={toOptions(TYPES)} />
          </>
        }
        data={all.filter(group => (!seed || group.seed === seed) && (!type || group.type === type))}
        columns={columns}
        getRowId={group => `${group.seed}/${group.name}`}
        loading={groups.isPending}
        error={groups.data ? undefined : (seeds.error ?? groups.error)}
        onRetry={() => void (seeds.data ? groups : seeds).refetch()}
        emptyMessage="No rule groups available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <RuleGroupDialog onClose={() => setAdding(false)} />}
      {editing && <RuleGroupDialog group={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Rule Group"
          description={
            <>
              Delete <b>{removing.name}</b> rule group of <b>{removing.seed}</b> seed permanently?
            </>
          }
          onDelete={() =>
            deleteAdminRuleGroup({
              path: {seed_name: removing.seed, rulegroup_id: removing.name ?? ''},
              throwOnError: true,
            })
          }
          success={`The Rule Group ${removing.name} was deleted`}
          invalidate={[RULE_GROUPS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

const schema = z.object({seed: required, type: required, data: ruleGroupYaml});

/** Edits the given rule group, or adds a new one. */
function RuleGroupDialog({group, onClose}: {group?: RuleGroup; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const seeds = useSeedNames().data ?? [];
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      seed: group?.seed ?? '',
      type: group?.type ?? '',
      data: group?.data ? decodeBase64(group.data) : '',
    },
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: async ({seed, type, data}: z.infer<typeof schema>): Promise<string> => {
      const name = group?.name ?? fromYaml<{name?: string}>(data)?.name ?? '';
      const path = {seed_name: seed};
      const body = {name, data: encodeBase64(data), type} as unknown as ApiRuleGroup;
      if (group) {
        await updateAdminRuleGroup({path: {...path, rulegroup_id: name}, body, throwOnError: true});
        return `The Rule Group ${name} was updated`;
      }
      await createAdminRuleGroup({path, body, throwOnError: true});
      return `The Rule Group ${name} was created`;
    },
    onSuccess: message => {
      notify.success(message);
      void queryClient.invalidateQueries({queryKey: RULE_GROUPS});
      onClose();
    },
  });

  return (
    <FormDialog
      title={group ? 'Edit Rule Group' : 'Add Rule Group'}
      description={
        group && (
          <>
            Edit <b>{group.name}</b> rule group of <b>{group.seed}</b> seed
          </>
        )
      }
      submitLabel={group ? 'Save Changes' : 'Add Rule Group'}
      submitId="km-rule-group-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!group && <SelectField control={control} name="seed" label="Seed" required options={toOptions(seeds)} />}
      <SelectField control={control} name="type" label="Type" required options={toOptions(TYPES)} />
      <YamlFormField control={control} name="data" label="Data" required />
    </FormDialog>
  );
}
