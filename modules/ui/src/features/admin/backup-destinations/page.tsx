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

import {Badge, DataTable, ListPage, Page, PageContent, PageHeader, Section, type ColumnDef} from '@kubermatic/ui-kit';
import {Check, KeyRound, Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useQuery} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {deleteBackupDestination, listSeeds} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useUserSettings} from '@/data/me';
import {CredentialsDialog, DestinationDialog} from './dialogs';
import {ADMIN_SEEDS, backupSettings, type Destination, type Seed} from './data';

type Open = {seed: Seed; destination?: Destination; action: 'edit' | 'credentials' | 'delete'};

export function BackupDestinationsPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const [open, setOpen] = useState<Open>();
  const close = (): void => setOpen(undefined);

  const seeds = useQuery({
    queryKey: ADMIN_SEEDS,
    queryFn: async ({signal}) => (await listSeeds({signal, throwOnError: true})).data as Seed[],
    refetchInterval: 60_000,
  });

  if (!seeds.data?.length) {
    return (
      <ListPage
        title="Backup Destinations"
        data={[]}
        columns={[{id: 'name', header: 'Seed'}]}
        loading={seeds.isPending}
        error={seeds.error}
        onRetry={() => void seeds.refetch()}
        emptyMessage="No seeds available."
      />
    );
  }

  const columnsOf = (seed: Seed): ColumnDef<Destination>[] => [
    {
      accessorKey: 'name',
      header: 'Destination Name',
      cell: ({row: {original: destination}}) => (
        <span className="flex items-center gap-2">
          {destination.name}
          {destination.isDefault && <Badge variant="secondary">default</Badge>}
        </span>
      ),
    },
    {accessorKey: 'bucketName', header: 'Bucket'},
    {accessorKey: 'endpoint', header: 'Endpoint'},
    {
      id: 'credentials',
      header: 'Credentials',
      accessorFn: destination => !!destination.credentials,
      cell: ({getValue}) => getValue() && <Check role="img" aria-label="Available" className="size-4" />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: destination}}) => (
        <div className="flex justify-end gap-1">
          <RowAction
            label="Edit destination"
            icon={<Pencil />}
            allowed
            onClick={() => setOpen({seed, destination, action: 'edit'})}
          />
          <RowAction
            label="Edit credentials"
            icon={<KeyRound />}
            allowed
            onClick={() => setOpen({seed, destination, action: 'credentials'})}
          />
          <RowAction
            label="Delete destination"
            icon={<Trash2 />}
            allowed={!destination.isDefault}
            reason="The default destination cannot be deleted."
            onClick={() => setOpen({seed, destination, action: 'delete'})}
          />
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader title="Backup Destinations" />
      <PageContent className="flex flex-col gap-6">
        {seeds.data.map((seed, index) => (
          <Section
            key={seed.name}
            title={seed.name}
            actions={
              <PageAction
                id={index === 0 ? 'km-add-destination' : undefined}
                label="Add Destination"
                icon={<Plus />}
                allowed
                onClick={() => setOpen({seed, action: 'edit'})}
              />
            }
          >
            <DataTable
              caption={`Destinations of ${seed.name}`}
              data={backupSettings(seed).destinations}
              columns={columnsOf(seed)}
              getRowId={destination => destination.name}
              emptyMessage="No destinations available."
              initialSorting={[{id: 'name', desc: false}]}
              pageSize={itemsPerPage}
            />
          </Section>
        ))}
      </PageContent>
      {open?.action === 'edit' && <DestinationDialog {...open} onClose={close} />}
      {open?.action === 'credentials' && open.destination && (
        <CredentialsDialog seedName={open.seed.name} destination={open.destination.name} onClose={close} />
      )}
      {open?.action === 'delete' && open.destination && (
        <DeleteDialog
          title="Delete Destination"
          description={
            <>
              Delete <b>{open.destination.name}</b> destination permanently? Associated backups and snapshots will not
              be usable after deleting this destination.
            </>
          }
          confirmLabel="Delete Destination"
          onDelete={() =>
            deleteBackupDestination({
              path: {seed_name: open.seed.name, backup_destination: open.destination!.name},
              throwOnError: true,
            })
          }
          success={`Deleting the ${open.destination.name} destination`}
          invalidate={[ADMIN_SEEDS]}
          onClose={close}
        />
      )}
    </Page>
  );
}
