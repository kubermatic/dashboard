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
  CodeBlock,
  ConfirmDialog,
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  Field,
  Input,
  StatusBadge,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Download, Pencil, Plus, RefreshCw, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  addTokenToServiceAccount,
  deleteServiceAccountToken,
  listServiceAccountTokens,
  patchServiceAccountToken,
  updateServiceAccountToken,
  type PublicServiceAccountToken,
  type ServiceAccount,
  type ServiceAccountToken,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {RelativeTime} from '@/components/relative-time';
import {notify} from '@/lib/notify';
import {usePermission} from '@/lib/permissions';
import {labelValue} from '@/lib/validation';

interface TokensProps {
  projectId: string;
  account: ServiceAccount;
  onClose: () => void;
}

const queryKey = ({projectId, account}: Pick<TokensProps, 'projectId' | 'account'>): (string | undefined)[] => [
  'service-account-tokens',
  projectId,
  account.id,
];

type OpenDialog = {type: 'edit' | 'regenerate' | 'delete'; token: PublicServiceAccountToken} | {type: 'add'};

export function TokensDrawer({projectId, account, onClose}: TokensProps): ReactNode {
  const can = usePermission(projectId);
  const [dialog, setDialog] = useState<OpenDialog>();
  // The API returns the secret only once, so it is kept until the user closes the dialog.
  const [created, setCreated] = useState<ServiceAccountToken>();

  const tokens = useQuery({
    queryKey: queryKey({projectId, account}),
    queryFn: async ({signal}) =>
      (
        await listServiceAccountTokens({
          path: {project_id: projectId, serviceaccount_id: account.id!},
          signal,
          throwOnError: true,
        })
      ).data as PublicServiceAccountToken[],
    refetchInterval: POLL.normal,
  });

  const columns: ColumnDef<PublicServiceAccountToken>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: token}}) => (
        <span id={`km-serviceaccount-token-name-${token.name}`} className="flex items-center gap-2">
          {token.name}
          {token.invalidated && <StatusBadge tone="error">No longer valid</StatusBadge>}
        </span>
      ),
    },
    {accessorKey: 'expiry', header: 'Expiry', cell: ({row}) => <RelativeTime value={row.original.expiry} />},
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: token}}) => (
        <div className="flex justify-end gap-1">
          <RowAction
            label="Regenerate token"
            icon={<RefreshCw />}
            allowed={can('serviceaccountToken', 'edit')}
            onClick={() => setDialog({type: 'regenerate', token})}
          />
          <RowAction
            label="Edit token"
            icon={<Pencil />}
            allowed={can('serviceaccountToken', 'edit') && !token.invalidated}
            reason={token.invalidated ? 'This token is no longer valid. Regenerate or delete it.' : undefined}
            onClick={() => setDialog({type: 'edit', token})}
          />
          <RowAction
            label="Delete token"
            icon={<Trash2 />}
            allowed={can('serviceaccountToken', 'delete')}
            onClick={() => setDialog({type: 'delete', token})}
          />
        </div>
      ),
    },
  ];

  const target = {projectId, account, onClose: () => setDialog(undefined)};
  return (
    <>
      <Drawer open onOpenChange={open => !open && onClose()}>
        <DrawerContent size="lg">
          <DrawerHeader>
            <DrawerTitle>{account.name}</DrawerTitle>
            <DrawerDescription>Tokens of this service account</DrawerDescription>
          </DrawerHeader>
          <DrawerBody>
            <DataTable
              toolbar={
                <PageAction
                  id="km-add-serviceaccount-token"
                  label="Add Token"
                  icon={<Plus />}
                  allowed={can('serviceaccountToken', 'create')}
                  onClick={() => setDialog({type: 'add'})}
                />
              }
              data={tokens.data ?? []}
              columns={columns}
              getRowId={token => token.id ?? ''}
              loading={tokens.isPending}
              error={tokens.data ? undefined : tokens.error}
              onRetry={() => void tokens.refetch()}
              emptyMessage="No tokens available."
              initialSorting={[{id: 'name', desc: false}]}
              caption={`Tokens of ${account.name}`}
            />
          </DrawerBody>
        </DrawerContent>
      </Drawer>
      {dialog?.type === 'add' && <TokenNameDialog {...target} onCreated={setCreated} />}
      {dialog?.type === 'edit' && <TokenNameDialog {...target} token={dialog.token} />}
      {dialog?.type === 'regenerate' && (
        <RegenerateTokenDialog {...target} token={dialog.token} onCreated={setCreated} />
      )}
      {dialog?.type === 'delete' && <DeleteTokenDialog {...target} token={dialog.token} />}
      {created && <SecretDialog projectId={projectId} token={created} onClose={() => setCreated(undefined)} />}
    </>
  );
}

const schema = z.object({name: labelValue});

/** Renames the given token, or adds a new one. */
function TokenNameDialog(
  props: TokensProps & {token?: PublicServiceAccountToken; onCreated?: (token: ServiceAccountToken) => void},
): ReactNode {
  const {projectId, account, token, onCreated, onClose} = props;
  const queryClient = useQueryClient();
  const title = token ? 'Edit Token' : 'Add Token';
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {name: token?.name ?? ''},
    mode: 'onTouched',
  });
  const path = {project_id: projectId, serviceaccount_id: account.id!};

  const save = useMutation({
    mutationFn: async ({name}: z.infer<typeof schema>) => {
      if (token) {
        // The API reads this as a JSON merge patch. The generated type describes it as a list of bytes.
        const body = {name} as unknown as Parameters<typeof patchServiceAccountToken>[0]['body'];
        await patchServiceAccountToken({path: {...path, token_id: token.id!}, body, throwOnError: true});
        return undefined;
      }
      return (await addTokenToServiceAccount({path, body: {name}, throwOnError: true})).data as ServiceAccountToken;
    },
    onSuccess: (created, {name}) => {
      notify.success(
        token ? `Updated the ${name} token` : `Added the ${name} token to the ${account.name} service account`,
      );
      void queryClient.invalidateQueries({queryKey: queryKey(props)});
      if (created) {
        onCreated?.(created);
      }
      onClose();
    },
  });

  return (
    <FormDialog
      title={title}
      submitLabel={token ? 'Save Changes' : title}
      submitId="km-serviceaccount-token-dialog-update-btn"
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <Field label="Name" required error={form.formState.errors.name?.message}>
        <Input id="km-serviceaccount-token-dialog-name-input" autoComplete="off" {...form.register('name')} />
      </Field>
    </FormDialog>
  );
}

interface TokenProps extends TokensProps {
  token: PublicServiceAccountToken;
}

function RegenerateTokenDialog(props: TokenProps & {onCreated: (token: ServiceAccountToken) => void}): ReactNode {
  const {projectId, account, token, onCreated, onClose} = props;
  const queryClient = useQueryClient();
  const regenerate = useMutation({
    mutationFn: async () =>
      (
        await updateServiceAccountToken({
          path: {project_id: projectId, serviceaccount_id: account.id!, token_id: token.id!},
          body: token,
          throwOnError: true,
        })
      ).data as ServiceAccountToken,
    onSuccess: created => {
      notify.success(`Regenerated the ${token.name} token`);
      void queryClient.invalidateQueries({queryKey: queryKey(props)});
      onCreated(created);
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      title="Regenerate Token"
      description={
        <>
          Regenerate <b>{token.name}</b>? The current token stops working immediately.
        </>
      }
      confirmLabel="Regenerate"
      busy={regenerate.isPending}
      onConfirm={() => regenerate.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}

function DeleteTokenDialog(props: TokenProps): ReactNode {
  const {projectId, account, token, onClose} = props;
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      deleteServiceAccountToken({
        path: {project_id: projectId, serviceaccount_id: account.id!, token_id: token.id!},
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Removed the ${token.name} token from the ${account.name} service account`);
      void queryClient.invalidateQueries({queryKey: queryKey(props)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Delete Token"
      description={
        <>
          Delete <b>{token.name}</b> token of <b>{account.name}</b> service account permanently?
        </>
      }
      confirmLabel="Delete"
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}

function SecretDialog(props: {projectId: string; token: ServiceAccountToken; onClose: () => void}): ReactNode {
  const {projectId, token, onClose} = props;
  const secret = token.token ?? '';

  const download = (): void => {
    const url = URL.createObjectURL(new Blob([secret], {type: 'text/plain'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${window.location.host}-${projectId}-${token.name}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    // Only the button closes this dialog: a stray click outside must not lose the secret.
    <Dialog open>
      <DialogContent showClose={false}>
        <DialogHeader>
          <DialogTitle>Token Information</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          <Alert tone="warning">Copy or download the token now. You cannot see it again.</Alert>
          <CodeBlock>{secret}</CodeBlock>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={download}>
            <Download />
            Download
          </Button>
          <Button id="km-serviceaccount-token-dialog-confirm-btn" onClick={onClose}>
            Got It
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
