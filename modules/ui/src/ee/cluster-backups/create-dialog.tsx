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

import {Field, Input, KeyValueEditor, type KeyValuePair} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm} from 'react-hook-form';
import {z} from 'zod';
import type {Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {toLabels} from '@/lib/labels';
import {notify} from '@/lib/notify';
import {cronExpression, resourceName} from '@/lib/validation';
import {CheckboxField} from './checkbox-field';
import {createClusterResource, duration, resourcesKey, storageLocationName, useNamespaces} from './data';
import {ALL_NAMESPACES, includedNamespaces, NamespacesField, namespacesSchema} from './namespaces-field';

// The storage location that KKP sets up in every cluster with backups.
const STORAGE_LOCATION = 'default-cluster-backup-bsl';

const backupSchema = z.object({
  name: resourceName('Name'),
  namespaces: namespacesSchema,
  schedule: z.string(),
  ttl: duration,
  defaultVolumesToFsBackup: z.boolean(),
  labels: z.array(z.custom<KeyValuePair>()),
});
const scheduleSchema = backupSchema.extend({schedule: cronExpression});

type Values = z.infer<typeof backupSchema>;

interface CreateDialogProps {
  type: 'Backup' | 'Schedule';
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

export function CreateDialog({type, projectId, cluster, onClose}: CreateDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const clusterId = cluster.id!;
  const isSchedule = type === 'Schedule';
  const kind = isSchedule ? 'clusterbackupschedule' : 'clusterbackup';
  const namespaces = useNamespaces(projectId, clusterId);
  const form = useForm<Values>({
    resolver: zodResolver(isSchedule ? scheduleSchema : backupSchema),
    defaultValues: {
      name: '',
      namespaces: ALL_NAMESPACES,
      schedule: '',
      ttl: '',
      defaultVolumesToFsBackup: true,
      labels: [],
    },
    mode: 'onTouched',
  });
  const {errors} = form.formState;

  const create = useMutation({
    mutationFn: ({name, schedule, labels, ttl, defaultVolumesToFsBackup, ...values}: Values) => {
      const backup = {
        storageLocation: STORAGE_LOCATION,
        clusterid: clusterId,
        defaultVolumesToFsBackup,
        ...includedNamespaces(values.namespaces),
        labelSelector: {matchLabels: toLabels(labels)},
        ...(ttl && {ttl}),
      };
      const spec = isSchedule ? {schedule, template: backup} : backup;
      return createClusterResource(kind, projectId, clusterId, {name, spec});
    },
    onSuccess: ({name}) => {
      notify.success(`Created the ${name} ${type}`);
      void queryClient.invalidateQueries({queryKey: resourcesKey(kind, projectId, clusterId)});
      onClose();
    },
  });

  return (
    <FormDialog
      title={`Create Cluster ${type}`}
      description={
        <>
          Cluster name: <b>{cluster.name}</b>
        </>
      }
      submitLabel={`Create ${type}`}
      busy={create.isPending}
      onSubmit={form.handleSubmit(values => create.mutate(values))}
      onClose={onClose}
    >
      <Field
        label="Name"
        description={`The name of the created cluster ${type.toLowerCase()}.`}
        required
        error={errors.name?.message}
      >
        <Input autoComplete="off" {...form.register('name')} />
      </Field>
      <Field
        label="Backup Storage Location"
        description="The name of the backup storage location used during cluster creation."
      >
        <Input value={storageLocationName(cluster)} disabled />
      </Field>
      <Controller
        control={form.control}
        name="namespaces"
        render={({field}) => (
          <NamespacesField
            allLabel="Backup All Namespaces"
            description="Namespaces to include in the backup."
            options={namespaces.data ?? []}
            loading={namespaces.isPending}
            value={field.value}
            onChange={field.onChange}
            error={errors.namespaces?.message ?? errors.namespaces?.root?.message}
          />
        )}
      />
      {isSchedule && (
        <Field
          label="Schedule"
          description="Cron expression that describes how often a backup should be created."
          required
          error={errors.schedule?.message}
        >
          <Input autoComplete="off" {...form.register('schedule')} />
        </Field>
      )}
      <Field
        label="Expires In"
        description="Duration in hours, minutes and seconds (e.g., 168h or 24h10m10s). The amount of time before this backup is eligible for garbage collection. If not specified, a default value of 30 days will be used."
        error={errors.ttl?.message}
      >
        <Input autoComplete="off" {...form.register('ttl')} />
      </Field>
      <Controller
        control={form.control}
        name="defaultVolumesToFsBackup"
        render={({field}) => (
          <CheckboxField
            label="Default Volumes"
            description="Whether pod volume file system backup should be used for all volumes by default."
            checked={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={form.control}
        name="labels"
        render={({field}) => (
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Labels</legend>
            <KeyValueEditor value={field.value} onValueChange={field.onChange} addLabel="Add Label" />
          </fieldset>
        )}
      />
    </FormDialog>
  );
}
