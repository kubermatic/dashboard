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

import {Badge, ListPage, type ColumnDef} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {useState, type ReactNode} from 'react';
import {setAdmin, type Admin} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useMe, useUserSettings} from '@/data/me';
import {AddUserDialog} from '../add-user-dialog';
import {ACCOUNTS, ADMINS, useAdmins} from '../users';

export function AdministratorsPage(): ReactNode {
  const me = useMe();
  const admins = useAdmins();
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Admin>();

  const grantedBy = (admin: Admin): string | undefined =>
    edition.isEnterprise && admin.grantedByGroup
      ? `Admin granted via OIDC group '${admin.grantedByGroup}'. Remove the group from Admin Groups settings to revoke.`
      : undefined;

  const columns: ColumnDef<Admin>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: admin}}) => (
        <span className="flex flex-wrap items-center gap-2">
          {admin.name}
          {grantedBy(admin) && (
            <Badge variant="secondary" title={grantedBy(admin)}>
              via {admin.grantedByGroup}
            </Badge>
          )}
        </span>
      ),
    },
    {accessorKey: 'email', header: 'Email'},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: admin}}) => (
        <RowAction
          id={`km-admin-delete-${toBase64(admin.email)}`}
          label="Remove Administrator"
          icon={<Trash2 />}
          allowed={!!me && admin.email !== me.email && !grantedBy(admin)}
          reason={grantedBy(admin) ?? 'You cannot remove yourself.'}
          onClick={() => setRemoving(admin)}
        />
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Administrators"
        actions={
          <PageAction
            id="km-add-admin-btn"
            label="Add Administrator"
            icon={<Plus />}
            allowed
            onClick={() => setAdding(true)}
          />
        }
        data={admins.data ?? []}
        columns={columns}
        getRowId={admin => admin.email ?? ''}
        loading={admins.isPending}
        error={admins.data ? undefined : admins.error}
        onRetry={() => void admins.refetch()}
        emptyMessage="No administrators available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && (
        <AddUserDialog
          title="Add Administrator"
          inputId="km-add-admin-dialog-email-input"
          submitId="km-add-admin-dialog-save-btn"
          role={{isAdmin: true}}
          group="admin"
          onClose={() => setAdding(false)}
        />
      )}
      {removing && (
        <DeleteDialog
          title="Remove Administrator"
          description={
            <>
              Remove <b>{removing.name || removing.email}</b> from administrators?
            </>
          }
          confirmLabel="Remove"
          onDelete={() => setAdmin({body: {...removing, isAdmin: false}, throwOnError: true})}
          success={`Removed the ${removing.name || removing.email} user from the admin group`}
          invalidate={[ADMINS, ACCOUNTS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

// `btoa` alone fails for characters outside of Latin-1.
const toBase64 = (text = ''): string => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
