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

import {Alert, ListPage, MultiCombobox, Switch, type ColumnDef} from '@kubermatic/ui-kit';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {
  listApplicationDefinitions,
  patchApplicationDefinition,
  type ApplicationDefinitionListItem,
  type ApplicationDefinitionListItemSpec,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {useDatacenters} from '@/data/datacenters';
import {useUserSettings} from '@/data/me';
import {applyMergePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';

const APPLICATIONS = ['application-definitions'];
const MANAGED_BY = 'apps.kubermatic.k8c.io/managed-by';

type App = ApplicationDefinitionListItem;

interface Change {
  name: string;
  spec: Pick<ApplicationDefinitionListItemSpec, 'default' | 'enforced' | 'selector'>;
}

/** Changes an application, and shows the change at once. */
function useChange(): (change: Change) => void {
  const queryClient = useQueryClient();
  const {mutate} = useMutation({
    mutationKey: APPLICATIONS,
    scope: {id: 'application-definitions'},
    mutationFn: async ({name, spec}: Change) =>
      patchApplicationDefinition({path: {appdef_name: name}, body: {spec}, throwOnError: true}),
    // Show the change at once. A refresh that is on its way would undo it.
    onMutate: async ({name, spec}) => {
      await queryClient.cancelQueries({queryKey: APPLICATIONS});
      queryClient.setQueryData<App[]>(APPLICATIONS, list =>
        list?.map(app => (app.name === name ? (applyMergePatch(app, {spec}) as App) : app)),
      );
    },
    onSuccess: (_, {name}) => notify.success(`Updated the ${name} application`),
    onSettled: () =>
      queryClient.isMutating({mutationKey: APPLICATIONS}) === 1 &&
      queryClient.invalidateQueries({queryKey: APPLICATIONS}),
  });
  return mutate;
}

function DefaultSwitch({app}: {app: App}): ReactNode {
  const change = useChange();
  return (
    <Switch
      aria-label={`Default ${app.name}`}
      checked={!!app.spec?.default}
      disabled={!!app.spec?.enforced}
      onCheckedChange={checked => change({name: app.name!, spec: {default: checked}})}
    />
  );
}

function EnforceSwitch({app}: {app: App}): ReactNode {
  const change = useChange();
  return (
    <Switch
      aria-label={`Enforce ${app.name}`}
      checked={!!app.spec?.enforced}
      onCheckedChange={enforced => change({name: app.name!, spec: {enforced}})}
    />
  );
}

function Datacenters({app}: {app: App}): ReactNode {
  const change = useChange();
  const {data: datacenters = []} = useDatacenters();
  return (
    <MultiCombobox
      aria-label={`Datacenters of ${app.name}`}
      className="min-w-56"
      placeholder="Select Datacenters"
      options={datacenters.map(({metadata}) => metadata?.name ?? '')}
      value={app.spec?.selector?.datacenters ?? []}
      onValueChange={names => change({name: app.name!, spec: {selector: {datacenters: names}}})}
    />
  );
}

// Defined once. New cell functions would replace the controls, and with them the focus, at every change.
const COLUMNS: ColumnDef<App>[] = [
  {accessorKey: 'name', header: 'Name'},
  {id: 'default', header: 'Default', enableSorting: false, cell: ({row}) => <DefaultSwitch app={row.original} />},
  {id: 'enforce', header: 'Enforce', enableSorting: false, cell: ({row}) => <EnforceSwitch app={row.original} />},
  {id: 'datacenters', header: 'Datacenters', enableSorting: false, cell: ({row}) => <Datacenters app={row.original} />},
];

export function ApplicationsPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const applications = useQuery({
    queryKey: APPLICATIONS,
    queryFn: async ({signal}) => ((await listApplicationDefinitions({signal, throwOnError: true})).data ?? []) as App[],
    refetchInterval: POLL.slow,
  });

  return (
    <ListPage
      title="Applications"
      description={
        <>
          Default applications are automatically installed to new clusters. Users can disable, update the applications
          afterwards and during cluster creation. Enforced applications are installed to all the clusters. Users cannot
          disable or modify them.
        </>
      }
      toolbar={
        <Alert tone="warning" className="w-full">
          To apply default or enforced applications to specific datacenters, it&apos;s recommended to first select the
          datacenters and then enable/disable enforced/default checkbox. Otherwise, the applications will be
          defaulted/enforced unconditionally on all clusters.
        </Alert>
      }
      data={(applications.data ?? []).filter(({name, labels}) => name && labels?.[MANAGED_BY] !== 'kkp')}
      columns={COLUMNS}
      getRowId={app => app.name ?? ''}
      loading={applications.isPending}
      error={applications.data ? undefined : applications.error}
      onRetry={() => void applications.refetch()}
      emptyMessage="No applications available."
      enableSearch
      searchPlaceholder="Search applications"
      initialSorting={[{id: 'name', desc: false}]}
      pageSize={itemsPerPage}
    />
  );
}
