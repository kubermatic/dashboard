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

import {DataTable, StatusBadge, type ColumnDef} from '@kubermatic/ui-kit';
import {hashKey, type UseQueryResult} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import type {Event} from '@/api/generated';
import {useUserSettings} from '@/data/me';
import {useAdminSettings} from '@/data/settings';
import {RelativeTime} from './relative-time';

const COLUMNS: ColumnDef<Event>[] = [
  {
    accessorKey: 'type',
    header: 'Severity',
    cell: ({row: {original: event}}) => (
      <StatusBadge tone={event.type === 'Warning' ? 'warning' : 'neutral'}>{event.type}</StatusBadge>
    ),
  },
  {
    accessorKey: 'message',
    header: 'Message',
    cell: ({row}) => <span className="block min-w-60 break-words whitespace-normal">{row.original.message}</span>,
  },
  {
    id: 'resource',
    header: 'Resource ID',
    accessorFn: ({involvedObject}) => involvedObject?.name,
    cell: ({getValue}) => <span className="break-all whitespace-normal">{getValue<string>()}</span>,
  },
  {id: 'kind', header: 'Type', accessorFn: ({involvedObject}) => involvedObject?.type},
  {accessorKey: 'count', header: 'Count'},
  {
    accessorKey: 'lastTimestamp',
    header: 'Occurred',
    cell: ({row}) => <RelativeTime value={row.original.lastTimestamp} />,
  },
];

/** Events of a cluster or of machines, with equal ones in one row. */
export function EventList({query}: {query: UseQueryResult<Event[]>}): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const hideWarnings = useAdminSettings().notifications?.hideErrorEvents;
  return (
    <DataTable
      caption="Events"
      data={groupEvents(query.data).filter(({type}) => !(hideWarnings && type === 'Warning'))}
      columns={COLUMNS}
      getRowId={eventKey}
      loading={query.isPending}
      error={query.data ? undefined : query.error}
      onRetry={() => void query.refetch()}
      emptyMessage="No events available."
      initialSorting={[{id: 'lastTimestamp', desc: true}]}
      pageSize={itemsPerPage}
    />
  );
}

const eventKey = ({message, type, involvedObject}: Event): string => hashKey([message, type, involvedObject?.name]);

/** Keeps the last one of equal events, with the sum of their counts. */
export function groupEvents(events: Event[] = []): Event[] {
  const groups = new Map<string, Event>();
  for (const event of events) {
    const count = (event.count ?? 1) + (groups.get(eventKey(event))?.count ?? 0);
    groups.set(eventKey(event), {...event, count});
  }
  return [...groups.values()];
}
