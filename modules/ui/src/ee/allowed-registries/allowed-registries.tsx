//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {Alert, DataTable, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createAllowedRegistry,
  deleteAllowedRegistry,
  listAllowedRegistries,
  patchAllowedRegistry,
  type AllowedRegistry,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {TextField} from '@/components/form-fields';
import {useUserSettings} from '@/data/me';
import {notify} from '@/lib/notify';
import {displayName, required} from '@/lib/validation';

const ALLOWED_REGISTRIES = ['allowed-registries'];

/** The registries that user clusters may pull images from. Part of the OPA page. */
export function AllowedRegistries(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AllowedRegistry>();
  const [removing, setRemoving] = useState<AllowedRegistry>();

  const registries = useQuery({
    queryKey: ALLOWED_REGISTRIES,
    queryFn: async ({signal}) =>
      ((await listAllowedRegistries({signal, throwOnError: true})).data ?? []) as AllowedRegistry[],
    refetchInterval: POLL.normal,
  });

  const columns: ColumnDef<AllowedRegistry>[] = [
    {accessorKey: 'name', header: 'Name'},
    {id: 'prefix', header: 'Registry Prefix', accessorFn: registry => registry.spec?.registryPrefix},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: registry}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit allowed registry" icon={<Pencil />} allowed onClick={() => setEditing(registry)} />
          <RowAction
            id={`km-allowed-registry-delete-btn-${registry.name}`}
            label="Delete allowed registry"
            icon={<Trash2 />}
            allowed
            onClick={() => setRemoving(registry)}
          />
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Allowed Registries"
        toolbar={
          <PageAction
            id="km-add-allowed-registry-btn"
            label="Add Allowed Registry"
            icon={<Plus />}
            allowed
            onClick={() => setAdding(true)}
          />
        }
        data={registries.data ?? []}
        columns={columns}
        getRowId={registry => registry.name ?? ''}
        loading={registries.isPending}
        error={registries.data ? undefined : registries.error}
        onRetry={() => void registries.refetch()}
        emptyMessage="No allowed registries available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <RegistryDialog onClose={() => setAdding(false)} />}
      {editing && <RegistryDialog registry={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Allowed Registry"
          description={
            <>
              Delete <b>{removing.name}</b> allowed registry permanently?
            </>
          }
          onDelete={() => deleteAllowedRegistry({path: {allowed_registry: removing.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${removing.name} allowed registry`}
          invalidate={[ALLOWED_REGISTRIES]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

const schema = z.object({name: displayName, registryPrefix: required});

/** Edits the given registry, or adds a new one. */
function RegistryDialog({registry, onClose}: {registry?: AllowedRegistry; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {name: registry?.name ?? '', registryPrefix: registry?.spec?.registryPrefix ?? ''},
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: async ({name, registryPrefix}: z.infer<typeof schema>) => {
      const body = {name, spec: {registryPrefix}};
      return registry
        ? patchAllowedRegistry({path: {allowed_registry: name}, body, throwOnError: true})
        : createAllowedRegistry({body, throwOnError: true});
    },
    onSuccess: (_, {name}) => {
      notify.success(`${registry ? 'Updated' : 'Created'} the ${name} allowed registry`);
      void queryClient.invalidateQueries({queryKey: ALLOWED_REGISTRIES});
      onClose();
    },
  });

  return (
    <FormDialog
      title={registry ? 'Edit Allowed Registry' : 'Add Allowed Registry'}
      description={
        registry && (
          <>
            Edit <b>{registry.name}</b> allowed registry
          </>
        )
      }
      submitLabel={registry ? 'Save Changes' : 'Add Allowed Registry'}
      submitId="km-allowed-registry-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!registry && <TextField control={control} name="name" label="Name" required />}
      <TextField control={control} name="registryPrefix" label="Registry Prefix" required />
      <Alert tone="warning">Adding this registry could compromise your infrastructure</Alert>
    </FormDialog>
  );
}
