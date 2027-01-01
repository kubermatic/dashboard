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
import type {ReactNode} from 'react';
import type {User} from '@/api/generated';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {useAccounts} from '../users';

const COLUMNS: ColumnDef<User>[] = [
  {accessorKey: 'name', header: 'Name'},
  {id: 'role', header: 'Role', accessorFn: user => (user.isAdmin ? 'Administrator' : 'User')},
  {accessorKey: 'email', header: 'Email'},
  {
    accessorKey: 'lastSeen',
    header: 'Last Seen',
    cell: ({row}) => (row.original.lastSeen ? <RelativeTime value={row.original.lastSeen} /> : 'Never'),
  },
  {
    accessorKey: 'creationTimestamp',
    header: 'Created',
    cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
  },
];

export function AccountsPage(): ReactNode {
  const accounts = useAccounts();
  const {itemsPerPage} = useUserSettings();
  return (
    <ListPage
      title="Accounts"
      data={accounts.data ?? []}
      columns={COLUMNS}
      getRowId={user => user.id ?? user.email ?? ''}
      loading={accounts.isPending}
      error={accounts.data ? undefined : accounts.error}
      onRetry={() => void accounts.refetch()}
      emptyMessage="No accounts available."
      enableSearch
      searchPlaceholder="Search accounts"
      initialSorting={[{id: 'name', desc: false}]}
      pageSize={itemsPerPage}
    />
  );
}
