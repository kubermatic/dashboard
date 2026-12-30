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
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {setAdmin, type User} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useUserSettings} from '@/data/me';
import {AddUserDialog} from '../add-user-dialog';
import {ACCOUNTS, useAccounts} from '../users';

export function GlobalViewersPage(): ReactNode {
  const accounts = useAccounts();
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<User>();

  const columns: ColumnDef<User>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'email', header: 'Email'},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row}) => (
        <RowAction label="Remove Global Viewer" icon={<Trash2 />} allowed onClick={() => setRemoving(row.original)} />
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Global Viewers"
        actions={<PageAction label="Add Global Viewer" icon={<Plus />} allowed onClick={() => setAdding(true)} />}
        data={(accounts.data ?? []).filter(user => user.isGlobalViewer)}
        columns={columns}
        getRowId={user => user.id ?? user.email ?? ''}
        loading={accounts.isPending}
        error={accounts.data ? undefined : accounts.error}
        onRetry={() => void accounts.refetch()}
        emptyMessage="No global viewers available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && (
        <AddUserDialog
          title="Add Global Viewer"
          role={{isGlobalViewer: true}}
          group="global viewer"
          onClose={() => setAdding(false)}
        />
      )}
      {removing && (
        <DeleteDialog
          title="Remove Global Viewer"
          description={
            <>
              Remove <b>{removing.name}</b> from Global Viewers Group?
            </>
          }
          confirmLabel="Remove"
          onDelete={() => setAdmin({body: {email: removing.email, isGlobalViewer: false}, throwOnError: true})}
          success={`Removed the ${removing.name} user from the global viewer group`}
          invalidate={[ACCOUNTS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}
