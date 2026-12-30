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
import {useState, type ReactNode} from 'react';
import {deleteDc, type Datacenter} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {Filter, toOptions} from '@/components/form-fields';
import {Flag, ProviderLogo} from '@/components/logos';
import {DATACENTERS, useDatacenters, useSeedNames} from '@/data/datacenters';
import {useUserSettings} from '@/data/me';
import {PROVIDER_KEYS, providerName} from '@/lib/clusters';
import {COUNTRIES, countryName} from './countries';
import {DatacenterDialog} from './dialog';

export function DatacentersPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const datacenters = useDatacenters();
  const seeds = useSeedNames();
  const [seed, setSeed] = useState('');
  const [country, setCountry] = useState('');
  const [provider, setProvider] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Datacenter>();
  const [removing, setRemoving] = useState<Datacenter>();

  const shown = (datacenters.data ?? []).filter(
    ({spec}) =>
      (!seed || spec?.seed === seed) &&
      (!country || spec?.country === country) &&
      (!provider || spec?.provider === provider),
  );

  const columns: ColumnDef<Datacenter>[] = [
    {id: 'name', header: 'Datacenter', accessorFn: datacenter => datacenter.metadata?.name},
    {id: 'seed', header: 'Seed Cluster', accessorFn: datacenter => datacenter.spec?.seed},
    {
      id: 'country',
      header: 'Country',
      accessorFn: datacenter => countryName(datacenter.spec?.country),
      cell: ({row, getValue}) => (
        <span className="flex items-center gap-2">
          <Flag country={row.original.spec?.country} />
          {getValue<string>()}
        </span>
      ),
    },
    {
      id: 'provider',
      header: 'Provider',
      accessorFn: datacenter => providerName(datacenter.spec?.provider),
      cell: ({row}) => <ProviderLogo provider={row.original.spec?.provider} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: datacenter}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit datacenter" icon={<Pencil />} allowed onClick={() => setEditing(datacenter)} />
          <RowAction
            id={`km-datacenter-delete-btn-${datacenter.metadata?.name}`}
            label="Delete datacenter"
            icon={<Trash2 />}
            allowed
            onClick={() => setRemoving(datacenter)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Dynamic Datacenters"
        actions={
          <PageAction
            id="km-admin-settings-add-dc-btn"
            label="Add Datacenter"
            icon={<Plus />}
            allowed
            onClick={() => setAdding(true)}
          />
        }
        toolbar={
          <>
            <Filter label="Seed" value={seed} onChange={setSeed} options={toOptions(seeds.data ?? [])} />
            <Filter label="Country" value={country} onChange={setCountry} options={COUNTRIES} />
            <Filter
              label="Provider"
              value={provider}
              onChange={setProvider}
              options={toOptions(PROVIDER_KEYS, providerName)}
            />
          </>
        }
        data={shown}
        columns={columns}
        getRowId={datacenter => datacenter.metadata?.name ?? ''}
        loading={datacenters.isPending}
        error={datacenters.data ? undefined : datacenters.error}
        onRetry={() => void datacenters.refetch()}
        emptyMessage="No datacenters available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <DatacenterDialog onClose={() => setAdding(false)} />}
      {editing && <DatacenterDialog datacenter={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Datacenter"
          description={
            <>
              Delete <b>{removing.metadata?.name}</b> datacenter permanently?
            </>
          }
          onDelete={() =>
            deleteDc({
              path: {seed_name: removing.spec?.seed ?? '', dc: removing.metadata?.name ?? ''},
              throwOnError: true,
            })
          }
          success={`Deleting the ${removing.metadata?.name} datacenter`}
          invalidate={[DATACENTERS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}
