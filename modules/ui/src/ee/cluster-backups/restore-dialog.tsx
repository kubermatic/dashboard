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

import {Field, Input} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import {FormDialog} from '@/components/form-dialog';
import {notify} from '@/lib/notify';
import {resourceName} from '@/lib/validation';
import {createClusterResource, resourcesKey, useNamespaces, type ClusterBackup} from './data';
import {ALL_NAMESPACES, includedNamespaces, NamespacesField, namespacesSchema} from './namespaces-field';

const schema = z.object({name: resourceName('Name'), namespaces: namespacesSchema});

interface RestoreDialogProps {
  projectId: string;
  clusterId: string;
  backup: ClusterBackup;
  onClose: () => void;
}

export function RestoreDialog({projectId, clusterId, backup, onClose}: RestoreDialogProps): ReactNode {
  const queryClient = useQueryClient();
  // Without a list, the backup contains all namespaces of the cluster.
  const included = backup.spec.includedNamespaces ?? [];
  const isComplete = included.length === 0;
  const inCluster = useNamespaces(projectId, clusterId, isComplete);
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {name: '', namespaces: ALL_NAMESPACES},
    mode: 'onTouched',
  });
  const {errors} = form.formState;

  const restore = useMutation({
    mutationFn: ({name, namespaces}: z.infer<typeof schema>) => {
      const spec = {backupName: backup.name, ...includedNamespaces(namespaces)};
      return createClusterResource('clusterrestore', projectId, clusterId, {name, spec});
    },
    onSuccess: ({name}) => {
      notify.success(`Restoring the ${name}`);
      void queryClient.invalidateQueries({queryKey: resourcesKey('clusterrestore', projectId, clusterId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={`Restore ${backup.name} Backup`}
      submitLabel="Restore Cluster"
      busy={restore.isPending}
      onSubmit={form.handleSubmit(values => restore.mutate(values))}
      onClose={onClose}
    >
      <Field
        label="Name"
        description="Choose a unique name for restore. Name can't be changed."
        required
        error={errors.name?.message}
      >
        <Input autoComplete="off" {...form.register('name')} />
      </Field>
      <Controller
        control={form.control}
        name="namespaces"
        render={({field}) => (
          <NamespacesField
            allLabel="Restore All Namespaces"
            description="Namespaces to include in the restore."
            options={isComplete ? (inCluster.data ?? []) : included}
            loading={isComplete && inCluster.isPending}
            value={field.value}
            onChange={field.onChange}
            error={errors.namespaces?.message ?? errors.namespaces?.root?.message}
          />
        )}
      />
    </FormDialog>
  );
}
