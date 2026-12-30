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
  ConfirmDialog,
  Field,
  Input,
  ListPage,
  StatusBadge,
  Textarea,
  type ColumnDef,
  type StatusBadgeProps,
} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useState, type ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import type {Announcement} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {useLoadedAdminSettings, usePatchAdminSettings} from '@/data/settings';
import {Toggle} from '../settings-form';

type Row = Announcement & {id: string};

// The API replaces this key with a new ID.
const NEW_ID = 'newAnnouncement';

export function AnnouncementsPage(): ReactNode {
  const settings = useLoadedAdminSettings();
  const {itemsPerPage} = useUserSettings();
  const [edited, setEdited] = useState<Row | 'new'>();
  const [deleting, setDeleting] = useState<Row>();

  const columns: ColumnDef<Row>[] = [
    {
      id: 'status',
      header: 'Status',
      accessorFn: row => status(row).label,
      cell: ({row}) => <StatusBadge tone={status(row.original).tone}>{status(row.original).label}</StatusBadge>,
    },
    {
      accessorKey: 'message',
      header: 'Message',
      cell: ({row}) => <span className="break-words whitespace-pre-line">{row.original.message}</span>,
    },
    {
      accessorKey: 'expires',
      header: 'Expiry',
      cell: ({row}) => row.original.expires && <RelativeTime value={row.original.expires} />,
    },
    {
      accessorKey: 'createdAt',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.createdAt} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: row}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit announcement" icon={<Pencil />} allowed onClick={() => setEdited(row)} />
          <RowAction label="Delete announcement" icon={<Trash2 />} allowed onClick={() => setDeleting(row)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <ListPage
        title="Announcements"
        actions={<PageAction label="Add Announcement" icon={<Plus />} allowed onClick={() => setEdited('new')} />}
        data={Object.entries(settings?.announcements ?? {}).map(([id, announcement]) => ({...announcement, id}))}
        columns={columns}
        getRowId={({id}) => id}
        loading={!settings}
        emptyMessage="No announcements available."
        initialSorting={[{id: 'createdAt', desc: true}]}
        pageSize={itemsPerPage}
      />
      {edited && (
        <AnnouncementDialog announcement={edited === 'new' ? undefined : edited} onClose={() => setEdited(undefined)} />
      )}
      {deleting && <DeleteAnnouncementDialog id={deleting.id} onClose={() => setDeleting(undefined)} />}
    </>
  );
}

function status({isActive, expires}: Announcement): {label: string; tone: StatusBadgeProps['tone']} {
  if (expires && new Date(expires) < new Date()) {
    return {label: 'Expired', tone: 'neutral'};
  }
  return isActive ? {label: 'Active', tone: 'success'} : {label: 'Paused', tone: 'warning'};
}

const startOfToday = (): number => new Date().setHours(0, 0, 0, 0);

const schema = z.object({
  message: z.string().min(1, 'The announcement message is required'),
  expires: z
    .string()
    .refine(value => !value || new Date(value).getTime() >= startOfToday(), 'The expiry date cannot be in the past.'),
  isActive: z.boolean(),
});

/** The format of a date and time field, in the time zone of the user. */
function toLocalInput(value?: string): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function AnnouncementDialog({announcement, onClose}: {announcement?: Row; onClose: () => void}): ReactNode {
  const {patch, isPending} = usePatchAdminSettings(
    announcement ? 'Announcement updated successfully.' : 'New announcement created successfully.',
  );
  const initialExpires = toLocalInput(announcement?.expires);
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      message: announcement?.message ?? '',
      expires: initialExpires,
      isActive: announcement ? !!announcement.isActive : true,
    },
    mode: 'onTouched',
  });
  const {errors} = form.formState;

  const save = form.handleSubmit(({message, isActive, expires: local}) => {
    // The field has no seconds, so an unchanged value is sent as it was.
    const changed = local ? new Date(local).toISOString() : null;
    const expires = announcement && local === initialExpires ? announcement.expires : changed;
    patch({announcements: {[announcement?.id ?? NEW_ID]: {message, isActive, expires}}}, {onSuccess: onClose});
  });

  return (
    <FormDialog
      title={announcement ? 'Edit Announcement' : 'Add Announcement'}
      submitLabel={announcement ? 'Save Changes' : 'Add Announcement'}
      busy={isPending}
      onSubmit={save}
      onClose={onClose}
    >
      <Field
        label="Message"
        required
        description="Text to be displayed on the announcement banner"
        error={errors.message?.message}
      >
        <Textarea rows={4} {...form.register('message')} />
      </Field>
      <Field
        label="Expires at"
        description="Leave it empty if the announcement does not expire."
        error={errors.expires?.message}
      >
        <Input type="datetime-local" {...form.register('expires')} />
      </Field>
      <Controller
        control={form.control}
        name="isActive"
        render={({field}) => <Toggle label="Activate" checked={field.value} onChange={field.onChange} />}
      />
    </FormDialog>
  );
}

function DeleteAnnouncementDialog({id, onClose}: {id: string; onClose: () => void}): ReactNode {
  const {patch, isPending} = usePatchAdminSettings();
  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Delete Announcement"
      description="Are you sure you want to delete this announcement permanently?"
      confirmLabel="Delete"
      busy={isPending}
      onConfirm={() => patch({announcements: {[id]: null}}, {onSuccess: onClose})}
      onOpenChange={open => !open && !isPending && onClose()}
    />
  );
}
