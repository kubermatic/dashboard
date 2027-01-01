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
  Alert,
  Button,
  DataTable,
  DescriptionItem,
  DescriptionList,
  ErrorState,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  StatusBadge,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {ChevronDown, ChevronRight} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {Link, Navigate, useParams} from 'react-router';
import {ProviderLogo} from '@/components/logos';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {deprecation, providerName} from '@/lib/clusters';
import {clusterCount, datacenterCount, seedStatus, useSeed, type Seed} from './data';

/** A provider, or one of its datacenters. */
interface Row {
  id: string;
  name: string;
  clusters: number;
  datacenters?: Row[];
}

const toRows = (seed: Seed): Row[] =>
  Object.entries(seed.providers ?? {}).map(([provider, counts = {}]) => ({
    id: provider,
    name: providerName(provider),
    clusters: Object.values(counts).reduce((total, count) => total + count, 0),
    datacenters: Object.entries(counts).map(([name, clusters]) => ({id: `${provider}/${name}`, name, clusters})),
  }));

const columns: ColumnDef<Row>[] = [
  {
    accessorKey: 'name',
    header: 'Provider',
    cell: ({row}) => {
      const {name} = row.original;
      if (row.depth > 0) {
        return <span className="pl-11">{name}</span>;
      }
      const open = row.getIsExpanded();
      return (
        <span className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Datacenters of ${name}`}
            aria-expanded={open}
            disabled={!row.getCanExpand()}
            onClick={() => row.toggleExpanded()}
          >
            {open ? <ChevronDown /> : <ChevronRight />}
          </Button>
          <ProviderLogo provider={row.original.id} />
        </span>
      );
    },
  },
  {id: 'datacenters', header: 'Datacenters', accessorFn: row => row.datacenters?.length},
  {accessorKey: 'clusters', header: 'Clusters'},
];

export function SeedPage(): ReactNode {
  const {seedName = ''} = useParams();
  const {itemsPerPage} = useUserSettings();
  const seed = useSeed(seedName);

  if (seed.isPending) {
    return <Spinner label="Loading seed" />;
  }
  if (!seed.data) {
    return <ErrorState error={seed.error} onRetry={() => void seed.refetch()} />;
  }
  if (!seed.data.name) {
    return <Navigate to="/settings/seeds" replace />;
  }

  const {name, location, created, providers = {}} = seed.data;
  const status = seedStatus(seed.data);
  const notice = 'anexia' in providers && deprecation('anexia');
  return (
    <Page>
      <PageHeader
        back={{label: 'Back to Seed Configurations', render: <Link to="/settings/seeds" />}}
        title={name}
        status={<StatusBadge tone={status.tone}>{status.text}</StatusBadge>}
      />
      <PageContent className="flex flex-col gap-6">
        {notice && <Alert tone="warning">{notice}</Alert>}
        <Section title="Details">
          <DescriptionList>
            <DescriptionItem term="Providers">{Object.keys(providers).length}</DescriptionItem>
            <DescriptionItem term="Datacenters">{datacenterCount(seed.data)}</DescriptionItem>
            <DescriptionItem term="Clusters">{clusterCount(seed.data)}</DescriptionItem>
            <DescriptionItem term="Location">{location}</DescriptionItem>
            <DescriptionItem term="Created">
              <RelativeTime value={created} />
            </DescriptionItem>
          </DescriptionList>
        </Section>
        <Section title="Providers">
          <DataTable
            caption="Providers"
            data={toRows(seed.data)}
            columns={columns}
            getRowId={row => row.id}
            getSubRows={row => row.datacenters}
            initialSorting={[{id: 'name', desc: false}]}
            emptyMessage="No providers available."
            pageSize={itemsPerPage}
          />
        </Section>
      </PageContent>
    </Page>
  );
}
