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

import {Alert} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {createOrUpdateBackupCredentials, updateSeed} from '@/api/generated';
import {CheckField, TextField} from '@/components/form-fields';
import {FormDialog} from '@/components/form-dialog';
import {notify} from '@/lib/notify';
import {required, resourceName} from '@/lib/validation';
import {ADMIN_SEEDS, backupSettings, type Destination, type Seed} from './data';

const editSchema = z.object({
  name: z.string(),
  bucketName: required,
  endpoint: required,
  isDefault: z.boolean(),
});

const createSchema = editSchema.extend({name: resourceName('Name')});

interface DestinationDialogProps {
  seed: Seed;
  destination?: Destination;
  onClose: () => void;
}

/** Edits the given destination, or adds a new one. */
export function DestinationDialog({seed, destination, onClose}: DestinationDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {defaultDestination} = backupSettings(seed);
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(destination ? editSchema : createSchema),
    defaultValues: {
      name: destination?.name ?? '',
      bucketName: destination?.bucketName ?? '',
      endpoint: destination?.endpoint ?? '',
      isDefault: !!destination?.isDefault,
    },
    mode: 'onTouched',
  });
  const isDefault = useWatch({control, name: 'isDefault'});

  const save = useMutation({
    mutationFn: ({name, bucketName, endpoint, isDefault}: z.infer<typeof editSchema>) => {
      const settings = seed.spec?.etcdBackupRestore;
      // Always send the default destination. The API clears it otherwise.
      const kept = destination?.isDefault ? '' : defaultDestination;
      return updateSeed({
        path: {seed_name: seed.name},
        body: {
          ...seed,
          spec: {
            ...seed.spec,
            etcdBackupRestore: {
              ...settings,
              destinations: {...settings?.destinations, [name]: {bucketName, endpoint}},
              defaultDestination: isDefault ? name : kept,
            },
          },
        },
        throwOnError: true,
      });
    },
    onSuccess: (_, {name}) => {
      notify.success(`${destination ? 'Updated' : 'Added'} the ${name} destination`);
      void queryClient.invalidateQueries({queryKey: ADMIN_SEEDS});
      onClose();
    },
  });

  return (
    <FormDialog
      title={destination ? 'Edit Destination' : 'Add Destination'}
      description={
        destination && (
          <>
            Edit <b>{destination.name}</b> destination
          </>
        )
      }
      submitLabel={destination ? 'Save Changes' : 'Add Destination'}
      submitId="km-destination-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!destination && <TextField control={control} name="name" label="Destination Name" required />}
      <TextField control={control} name="bucketName" label="Bucket" required />
      <TextField control={control} name="endpoint" label="Endpoint" required />
      <CheckField
        control={control}
        name="isDefault"
        label="Use as default for admin enforced backups for each cluster in the seed"
      />
      {isDefault && !destination?.isDefault && (
        <Alert tone="warning">
          Upon saving this setting, every new default backup will be created with this destination
          {defaultDestination && ` instead of "${defaultDestination}"`}, over time existing backups will be replaced by
          backups that use the new destination.
        </Alert>
      )}
    </FormDialog>
  );
}

const credentialsSchema = z.object({accessKeyId: required, secretAccessKey: required});

interface CredentialsDialogProps {
  seedName: string;
  destination: string;
  onClose: () => void;
}

export function CredentialsDialog({seedName, destination, onClose}: CredentialsDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(credentialsSchema),
    defaultValues: {accessKeyId: '', secretAccessKey: ''},
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: (s3: z.infer<typeof credentialsSchema>) =>
      createOrUpdateBackupCredentials({
        path: {seed_name: seedName},
        body: {backup_credentials: {destination, s3}},
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success('Updated backup credentials');
      void queryClient.invalidateQueries({queryKey: ADMIN_SEEDS});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Edit Destination Credentials"
      description={
        <>
          Edit <b>{destination}</b> destination credentials
        </>
      }
      submitLabel="Save Credentials"
      submitId="km-edit-credentials-dialog-save-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <TextField control={control} name="accessKeyId" label="Access Key ID" secret required />
      <TextField control={control} name="secretAccessKey" label="Secret Access Key" secret required />
    </FormDialog>
  );
}
