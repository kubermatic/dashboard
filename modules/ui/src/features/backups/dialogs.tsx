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
  Combobox,
  ConfirmDialog,
  DescriptionItem,
  DescriptionList,
  Field,
  Input,
  NumberInput,
  RadioGroup,
  RadioGroupItem,
  Spinner,
} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm, useWatch, type Resolver} from 'react-hook-form';
import {z} from 'zod';
import {
  createEtcdBackupConfig,
  createEtcdRestore,
  deleteEtcdBackupConfig,
  type EbcBody,
  type EtcdBackupConfig,
  type EtcdBackupConfigSpec,
} from '@/api/generated';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {backupsKey, restoresKey, useBackupDestinations, type BackupType} from '@/data/backups';
import {useClusters} from '@/data/clusters';
import {useDatacenter} from '@/data/datacenters';
import {useMe} from '@/data/me';
import {useProject} from '@/data/projects';
import {notify} from '@/lib/notify';
import {cronExpression, displayName, required} from '@/lib/validation';

interface AddDialogProps {
  projectId: string;
  onClose: () => void;
}

const SCHEDULES = {
  daily: {
    title: 'Daily',
    description:
      'Create a backup every day at 22:00 and save each backup for a week before it is automatically deleted.',
    spec: {schedule: '00 22 * * *', keep: 7},
  },
  weekly: {
    title: 'Weekly',
    description:
      'Create a backup every week at 22:00 on Monday and save each backup for 4 weeks before it is automatically deleted.',
    spec: {schedule: '00 22 * * 1', keep: 4},
  },
  monthly: {
    title: 'Monthly',
    description:
      'Create a backup every month at 22:00 on the 1st day of the month and save each backup for 3 months before it is automatically deleted.',
    spec: {schedule: '00 22 1 * *', keep: 3},
  },
  custom: {
    title: 'Custom Intervals',
    description: 'Set a custom backup time and how many backups should be kept.',
    spec: undefined,
  },
} as const;

const target = {clusterId: required, destination: required};
const keep = z.number('Number of Backups to Save is required.').int('Whole number expected.').min(1, 'Minimum is 1.');
const automaticSchema = z.discriminatedUnion('interval', [
  // The custom fields are hidden for these, so whatever they contain is fine.
  z.object({...target, name: displayName, interval: z.enum(['daily', 'weekly', 'monthly'])}),
  z.object({...target, name: displayName, interval: z.literal('custom'), schedule: cronExpression, keep}),
]);
const snapshotSchema = z.object({...target, name: required});

interface AutomaticValues extends TargetValues {
  name: string;
  interval: keyof typeof SCHEDULES;
  schedule: string;
  keep: number;
}

export function AddAutomaticBackupDialog({projectId, onClose}: AddDialogProps): ReactNode {
  const form = useForm<AutomaticValues, unknown, z.output<typeof automaticSchema>>({
    // The form always has all fields, the schema only some of them.
    resolver: zodResolver(automaticSchema) as Resolver<AutomaticValues, unknown, z.output<typeof automaticSchema>>,
    defaultValues: {clusterId: '', name: '', destination: '', interval: 'daily', schedule: '', keep: 1},
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const interval = useWatch({control: form.control, name: 'interval'});
  const add = useAddBackup(projectId, 'automatic backup', onClose);

  return (
    <FormDialog
      title="Add Automatic Backup"
      submitLabel="Add Automatic Backup"
      busy={add.isPending}
      onSubmit={form.handleSubmit(values => {
        const {name, clusterId, destination} = values;
        const schedule =
          values.interval === 'custom'
            ? {schedule: values.schedule, keep: values.keep}
            : SCHEDULES[values.interval].spec;
        add.mutate({name, spec: {clusterId, destination, ...schedule}});
      })}
      onClose={onClose}
    >
      <Field label="Name" required error={errors.name?.message} description="The name of the created automatic backup.">
        <Input autoComplete="off" {...form.register('name')} />
      </Field>
      <TargetFields
        projectId={projectId}
        value={useWatch({control: form.control})}
        errors={{clusterId: errors.clusterId?.message, destination: errors.destination?.message}}
        onChange={(field, value) => form.setValue(field, value, {shouldValidate: form.formState.isSubmitted})}
      />
      <Controller
        control={form.control}
        name="interval"
        render={({field}) => (
          <Field label="Interval">
            <RadioGroup aria-label="Interval" value={field.value} onValueChange={field.onChange}>
              {Object.entries(SCHEDULES).map(([value, {title, description}]) => (
                <RadioGroupItem key={value} value={value}>
                  <span className="flex flex-col">
                    <span className="font-medium">{title}</span>
                    <span className="text-sm text-muted-foreground">{description}</span>
                  </span>
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </Field>
        )}
      />
      {interval === 'custom' && (
        <>
          <Field
            label="Cron Expression"
            required
            error={errors.schedule?.message}
            description="Cron expression that describes how often a backup should be created."
          >
            <Input autoComplete="off" {...form.register('schedule')} />
          </Field>
          <Controller
            control={form.control}
            name="keep"
            render={({field}) => (
              <Field
                label="Number of Backups to Save"
                required
                error={errors.keep?.message}
                description="How many backups should be saved before deleting the oldest ones."
              >
                <NumberInput min={1} allowOutOfRange value={field.value} onValueChange={field.onChange} />
              </Field>
            )}
          />
        </>
      )}
    </FormDialog>
  );
}

export function AddSnapshotDialog({projectId, onClose}: AddDialogProps): ReactNode {
  const form = useForm({
    resolver: zodResolver(snapshotSchema),
    defaultValues: {clusterId: '', name: '', destination: ''},
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const add = useAddBackup(projectId, 'snapshot', onClose);

  return (
    <FormDialog
      title="Add Snapshot"
      submitLabel="Add Snapshot"
      busy={add.isPending}
      onSubmit={form.handleSubmit(({name, ...spec}) => add.mutate({name, spec}))}
      onClose={onClose}
    >
      <Field label="Name" required error={errors.name?.message} description="The name of the created snapshot.">
        <Input autoComplete="off" {...form.register('name')} />
      </Field>
      <TargetFields
        projectId={projectId}
        value={useWatch({control: form.control})}
        errors={{clusterId: errors.clusterId?.message, destination: errors.destination?.message}}
        onChange={(field, value) => form.setValue(field, value, {shouldValidate: form.formState.isSubmitted})}
      />
    </FormDialog>
  );
}

function useAddBackup(projectId: string, kind: string, onClose: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: EbcBody & {spec: EtcdBackupConfigSpec}) =>
      createEtcdBackupConfig({
        path: {project_id: projectId, cluster_id: body.spec.clusterId!},
        body,
        throwOnError: true,
      }),
    onSuccess: (_, {name}) => {
      notify.success(`Created the ${name} ${kind}`);
      void queryClient.invalidateQueries({queryKey: backupsKey(projectId)});
      onClose();
    },
  });
}

interface TargetValues {
  clusterId: string;
  destination: string;
}

interface TargetFieldsProps {
  projectId: string;
  value: Partial<TargetValues>;
  errors: Partial<TargetValues>;
  onChange: (field: keyof TargetValues, value: string) => void;
}

/** The cluster, and a destination that its seed offers. */
function TargetFields({projectId, value, errors, onChange}: TargetFieldsProps): ReactNode {
  const clusters = useClusters(projectId);
  const list = clusters.data?.clusters ?? [];
  const {clusterId = '', destination} = value;
  const seed = useDatacenter(list.find(({id}) => id === clusterId)?.spec?.cloud?.dc)?.spec?.seed;
  const destinations = useBackupDestinations(projectId, clusterId);
  const isAdmin = useMe()?.isAdmin;
  const noDestinations = isAdmin ? (
    <a href="/settings/backupdestinations" target="_blank" className="underline">
      Configure a destination for this seed.
    </a>
  ) : (
    'Contact your Administrator to configure a destination.'
  );

  return (
    <>
      <Field
        label="Cluster"
        required
        error={errors.clusterId}
        description="The list of existing clusters for the selected project."
      >
        <Combobox
          options={list.map(({id = '', name = ''}) => ({value: id, label: name}))}
          value={clusterId || null}
          onValueChange={id => {
            onChange('clusterId', id ?? '');
            // Another cluster can have other destinations.
            onChange('destination', '');
          }}
          loading={clusters.isPending}
          emptyMessage="No Clusters Available"
        />
      </Field>
      {clusterId &&
        (destinations.isPending ? (
          <Spinner label="Loading destinations" />
        ) : destinations.error ? (
          <Alert tone="error">{destinations.error.message}</Alert>
        ) : (
          <>
            {seed && (
              <DescriptionList>
                <DescriptionItem term="Seed">{seed}</DescriptionItem>
              </DescriptionList>
            )}
            <Field
              label="Destination"
              required
              error={errors.destination}
              description={
                destinations.data.length > 0
                  ? 'The list of existing destinations for the selected cluster seed.'
                  : noDestinations
              }
            >
              <Combobox
                options={destinations.data}
                value={destination || null}
                onValueChange={name => onChange('destination', name ?? '')}
                emptyMessage="No destinations available"
              />
            </Field>
          </>
        ))}
    </>
  );
}

interface DeleteBackupDialogProps {
  projectId: string;
  type: BackupType;
  backup: EtcdBackupConfig;
  onDeleted?: () => void;
  onClose: () => void;
}

export function DeleteBackupDialog({projectId, type, backup, ...callbacks}: DeleteBackupDialogProps): ReactNode {
  const projectName = useProject(projectId).data?.name ?? projectId;
  const name = <b>{backup.name}</b>;
  const texts =
    type === 'automatic'
      ? {
          title: 'Delete Automatic Backup',
          description: (
            <>
              Delete {name} automatic backup of <b>{projectName}</b> project and all its associated backups permanently?
            </>
          ),
          success: `Deleting the ${backup.name} automatic backup`,
        }
      : {
          title: 'Delete Snapshot',
          description: <>Delete {name} snapshot permanently?</>,
          confirmLabel: 'Delete Snapshot',
          success: `Deleting the ${backup.name} snapshot`,
          children: <Alert tone="warning">The data will be irreversibly lost.</Alert>,
        };
  return (
    <DeleteDialog
      {...texts}
      {...callbacks}
      onDelete={() =>
        deleteEtcdBackupConfig({
          path: {project_id: projectId, cluster_id: backup.spec!.clusterId!, ebc_id: backup.id!},
          throwOnError: true,
        })
      }
      invalidate={[backupsKey(projectId)]}
    />
  );
}

interface RestoreDialogProps {
  projectId: string;
  clusterId: string;
  backupName: string;
  destination?: string;
  onClose: () => void;
}

export function RestoreDialog({projectId, clusterId, backupName, destination, onClose}: RestoreDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      createEtcdRestore({
        path: {project_id: projectId, cluster_id: clusterId},
        body: {spec: {backupName, clusterId, destination}},
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Started restore process from the ${backupName} backup`);
      void queryClient.invalidateQueries({queryKey: restoresKey(projectId)});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Restore cluster etcd state"
      confirmLabel="Restore Cluster"
      busy={restore.isPending}
      onConfirm={() => restore.mutate()}
      onOpenChange={open => !open && !restore.isPending && onClose()}
    >
      <Alert tone="warning">
        Restoring from a backup <strong>irreversibly overwrites your current cluster machines state</strong>. This might
        result in orphaned resources still running on the machines in the background.
      </Alert>
      <DescriptionList>
        <DescriptionItem term="Backup">{backupName}</DescriptionItem>
        <DescriptionItem term="Cluster ID">{clusterId}</DescriptionItem>
      </DescriptionList>
    </ConfirmDialog>
  );
}
