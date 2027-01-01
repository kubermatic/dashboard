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

import {ListPage, StatusDot, type ColumnDef} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Link, useNavigate} from 'react-router';
import {useSeedNames} from '@/data/datacenters';
import {useUserSettings} from '@/data/me';
import {ProviderBadges} from '../provider-badges';
import {clusterCount, datacenterCount, seedStatus, useSeeds, type Seed} from './data';

export function SeedsPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const navigate = useNavigate();
  const names = useSeedNames();
  const seeds = useSeeds();
  const error = seeds.data ? undefined : (names.error ?? seeds.error);

  const columns: ColumnDef<Seed>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: seed}}) => {
        const {tone, text} = seedStatus(seed);
        return (
          <span className="flex items-center gap-2">
            <StatusDot tone={tone} label={text} title={text} />
            <Link
              to={seed.name ?? ''}
              className="font-medium hover:underline"
              onClick={event => event.stopPropagation()}
            >
              {seed.name}
            </Link>
          </span>
        );
      },
    },
    {
      id: 'providers',
      header: 'Providers',
      enableSorting: false,
      cell: ({row}) => (
        <ProviderBadges providers={Object.keys(row.original.providers ?? {}).map(name => ({name, enabled: true}))} />
      ),
    },
    {id: 'datacenters', header: 'Datacenters', accessorFn: datacenterCount},
    {id: 'clusters', header: 'Clusters', accessorFn: clusterCount},
    {accessorKey: 'location', header: 'Location'},
  ];

  return (
    <ListPage
      title="Seed Configurations"
      data={seeds.data ?? []}
      columns={columns}
      getRowId={seed => seed.name ?? ''}
      onRowClick={seed => void navigate(seed.name ?? '')}
      loading={seeds.isPending}
      error={error}
      onRetry={() => void (names.data ? seeds : names).refetch()}
      emptyMessage="No seeds available."
      initialSorting={[{id: 'name', desc: false}]}
      pageSize={itemsPerPage}
    />
  );
}
