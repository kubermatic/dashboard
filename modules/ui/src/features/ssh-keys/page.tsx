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
  CodeBlock,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  ListPage,
  Spinner,
  Textarea,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {Navigate} from 'react-router';
import {z} from 'zod';
import {createSshKey, deleteSshKey, type SshKey} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {RelativeTime} from '@/components/relative-time';
import {sshKeysKey, useSshKeys} from '@/data/access';
import {useUserSettings} from '@/data/me';
import {useFeatureGates, useProject, useProjectId} from '@/data/projects';
import {notify} from '@/lib/notify';
import {usePermission} from '@/lib/permissions';
import {displayName, sshPublicKey} from '@/lib/validation';

export function SshKeysPage(): ReactNode {
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const {data: featureGates} = useFeatureGates();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<SshKey>();
  const [deleting, setDeleting] = useState<SshKey>();

  const keys = useSshKeys(projectId);

  if (featureGates?.disableUserSSHKey) {
    return <Navigate to="/404" replace />;
  }

  const columns: ColumnDef<SshKey>[] = [
    {accessorKey: 'name', header: 'Name'},
    {id: 'fingerprint', accessorFn: key => key.spec?.fingerprint, header: 'Fingerprint'},
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: key}}) =>
        key.deletionTimestamp ? (
          <Spinner label="Deleting" />
        ) : (
          <RowAction
            id={`km-delete-sshkey-${key.name}`}
            label="Delete SSH key"
            icon={<Trash2 />}
            allowed={can('sshkeys', 'delete')}
            onClick={() => setDeleting(key)}
          />
        ),
    },
  ];

  return (
    <>
      <ListPage
        title="SSH Keys"
        actions={
          <PageAction
            id="km-add-ssh-key-top-btn"
            label="Add SSH Key"
            icon={<Plus />}
            allowed={can('sshkeys', 'create')}
            onClick={() => setAdding(true)}
          />
        }
        data={keys.data ?? []}
        columns={columns}
        getRowId={key => key.id ?? ''}
        loading={keys.isPending}
        error={keys.data ? undefined : keys.error}
        onRetry={() => void keys.refetch()}
        emptyMessage="No SSH keys available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={setShown}
      />
      {adding && <AddSshKeyDialog projectId={projectId} onClose={() => setAdding(false)} />}
      {shown && <PublicKeyDialog sshKey={shown} onClose={() => setShown(undefined)} />}
      {deleting && (
        <DeleteSshKeyDialog projectId={projectId} sshKey={deleting} onClose={() => setDeleting(undefined)} />
      )}
    </>
  );
}

const schema = z.object({name: displayName, publicKey: sshPublicKey});

/** Also used by the cluster wizard. */
interface AddSshKeyDialogProps {
  projectId: string;
  onAdded?: (sshKey: SshKey) => void;
  onClose: () => void;
}

export function AddSshKeyDialog({projectId, onAdded, onClose}: AddSshKeyDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const form = useForm({resolver: zodResolver(schema), defaultValues: {name: '', publicKey: ''}, mode: 'onTouched'});
  const {errors} = form.formState;
  const publicKey = form.register('publicKey');

  const add = useMutation({
    mutationFn: async ({name, publicKey}: z.infer<typeof schema>) =>
      (await createSshKey({path: {project_id: projectId}, body: {name, spec: {publicKey}}, throwOnError: true}))
        .data as SshKey,
    onSuccess: key => {
      notify.success(`Added the ${key.name} SSH key`);
      void queryClient.invalidateQueries({queryKey: sshKeysKey(projectId)});
      onAdded?.(key);
      onClose();
    },
  });

  // The comment at the end of a key usually says who it belongs to.
  const suggestName = (): void => {
    const comment = /^\S+ \S+ (.+)$/.exec(form.getValues('publicKey').trim())?.[1];
    if (comment && !form.getValues('name')) {
      form.setValue('name', comment, {shouldValidate: true});
    }
  };

  return (
    <FormDialog
      title="Add SSH Key"
      submitLabel="Add SSH Key"
      submitId="km-add-ssh-key-dialog-save"
      busy={add.isPending}
      onSubmit={form.handleSubmit(values => add.mutate(values))}
      onClose={onClose}
    >
      <Field label="Name" required error={errors.name?.message}>
        <Input id="name" autoComplete="off" {...form.register('name')} />
      </Field>
      <Field label="Public SSH Key" required error={errors.publicKey?.message}>
        <Textarea
          id="key"
          rows={6}
          {...publicKey}
          onBlur={event => {
            void publicKey.onBlur(event);
            suggestName();
          }}
        />
      </Field>
    </FormDialog>
  );
}

function PublicKeyDialog({sshKey, onClose}: {sshKey: SshKey; onClose: () => void}): ReactNode {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{sshKey.name}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <CodeBlock>{sshKey.spec?.publicKey ?? ''}</CodeBlock>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function DeleteSshKeyDialog(props: {projectId: string; sshKey: SshKey; onClose: () => void}): ReactNode {
  const {projectId, sshKey, onClose} = props;
  const queryClient = useQueryClient();
  const projectName = useProject(projectId).data?.name ?? projectId;
  const remove = useMutation({
    mutationFn: () => deleteSshKey({path: {project_id: projectId, key_id: sshKey.id!}, throwOnError: true}),
    onSuccess: () => {
      notify.success(`Removed the ${sshKey.name} SSH key from the ${projectName} project`);
      void queryClient.invalidateQueries({queryKey: sshKeysKey(projectId)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Delete SSH Key"
      description={
        <>
          Delete <b>{sshKey.name}</b> SSH key of <b>{projectName}</b> project permanently?
        </>
      }
      confirmLabel="Delete"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}
