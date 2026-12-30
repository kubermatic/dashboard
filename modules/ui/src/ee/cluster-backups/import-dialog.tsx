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

import {Alert, Code, Field, Input, Spinner} from '@kubermatic/ui-kit';
import {Check, File, Folder, FolderOpen} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery} from '@tanstack/react-query';
import {useMemo, useState, type ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  createBackupStorageLocation,
  listClusterBackupStorageLocationBucketObjects,
  type BslBody,
  type Cluster,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';
import {toTree, type Directory} from './bucket-tree';
import {duration, SYNC_PERIOD_HINT, useStorageLocations} from './data';
import {StorageLocationField} from './storage-location-field';

const schema = z.object({
  location: required,
  backupSyncPeriod: duration,
  path: z.string().min(1, 'Please select a backup path.'),
});

interface ImportDialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

/** Lets Velero in the cluster read the backups of a directory in the bucket of a storage location. */
export function ImportDialog({projectId, cluster, onClose}: ImportDialogProps): ReactNode {
  const locations = useStorageLocations(projectId).data;
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {location: '', backupSyncPeriod: '0', path: ''},
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const [name, path] = useWatch({control: form.control, name: ['location', 'path']});

  const objects = useQuery({
    queryKey: ['bucket-objects', projectId, name],
    queryFn: async ({signal}) =>
      (
        await listClusterBackupStorageLocationBucketObjects({
          path: {project_id: projectId, cbsl_name: name},
          signal,
          throwOnError: true,
        })
      ).data ?? [],
    enabled: !!name,
    retry: false,
  });
  const tree = useMemo(() => toTree((objects.data ?? []).map(({key}) => key ?? '')), [objects.data]);

  const importBackups = useMutation({
    mutationFn: (values: z.infer<typeof schema>) => {
      const spec = locations?.find(location => location.name === values.location)?.spec;
      const body = {
        cbslName: values.location,
        bslSpec: {
          ...spec,
          backupSyncPeriod: values.backupSyncPeriod || spec?.backupSyncPeriod,
          objectStorage: {...spec?.objectStorage, prefix: values.path},
        },
      };
      return createBackupStorageLocation({
        path: {project_id: projectId, cluster_id: cluster.id!},
        // The API describes durations as objects.
        body: body as unknown as BslBody,
        throwOnError: true,
      });
    },
    onSuccess: () => {
      notify.success(`New backup storage location created successfully in ${cluster.name} cluster.`);
      onClose();
    },
  });

  return (
    <FormDialog
      title="Import Backups"
      description={
        <>
          Target cluster name: <b>{cluster.name}</b>
        </>
      }
      submitLabel="Import Backup"
      busy={importBackups.isPending}
      onSubmit={form.handleSubmit(values => importBackups.mutate(values))}
      onClose={onClose}
    >
      <Controller
        control={form.control}
        name="location"
        render={({field}) => (
          <StorageLocationField
            projectId={projectId}
            value={field.value}
            error={errors.location?.message}
            onChange={value => {
              field.onChange(value);
              form.setValue('path', '');
              const spec = locations?.find(location => location.name === value)?.spec;
              form.setValue('backupSyncPeriod', spec?.backupSyncPeriod ?? '');
            }}
          />
        )}
      />
      {name && (
        <>
          <Field label="Backup Sync Period" description={SYNC_PERIOD_HINT} error={errors.backupSyncPeriod?.message}>
            <Input autoComplete="off" {...form.register('backupSyncPeriod')} />
          </Field>
          <Alert tone="info" title="Usage Guidelines">
            <p>
              The file explorer below shows the S3 bucket configured with the selected Backup Storage Location. Choose
              the directory which contains backups that are to be imported into the target cluster. By default, KKP uses
              the sub-directory convention of <Code>/&lt;project-id&gt;/&lt;cluster-id&gt;</Code> for each user cluster.
              The backup folder created by Velero contains <b>backups</b> and <b>kopia</b> directories.
            </p>
            <p className="mt-2">
              <b>NOTE:</b> If the path is incorrect, Velero won’t be able to sync the backups.
            </p>
          </Alert>
          {objects.isPending && <Spinner label="Loading the backups" />}
          {objects.error && <Alert tone="error">{objects.error.message}</Alert>}
          {objects.data && tree.directories.length === 0 && (
            <p className="text-sm">No backups available. Please select a different backup storage location.</p>
          )}
          {tree.directories.length > 0 && (
            <>
              <p className="text-sm" role="status">
                {path ? (
                  <>
                    Selected Backup Path: <Code>{path}</Code>
                  </>
                ) : (
                  <span className={errors.path ? 'text-destructive' : undefined}>Please select a backup path.</span>
                )}
              </p>
              <div className="max-h-72 overflow-auto rounded-md border border-border p-2">
                <DirectoryContent
                  directory={tree}
                  selected={path}
                  onSelect={value => form.setValue('path', value, {shouldValidate: true})}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                Disclaimer: Only AWS and Ceph S3 are supported so this feature is only tested for these providers.
              </p>
            </>
          )}
        </>
      )}
    </FormDialog>
  );
}

interface DirectoryProps {
  directory: Directory;
  selected: string;
  onSelect: (path: string) => void;
}

function DirectoryContent({directory, ...props}: DirectoryProps): ReactNode {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {directory.directories.map(child => (
        <DirectoryItem key={child.path} directory={child} {...props} />
      ))}
      {directory.files.map(file => (
        <li key={file} className="flex items-center gap-2 px-2 text-muted-foreground">
          <File aria-hidden className="size-3 shrink-0" />
          <span className="break-all">{file}</span>
        </li>
      ))}
    </ul>
  );
}

function DirectoryItem({directory, selected, onSelect}: DirectoryProps): ReactNode {
  const [open, setOpen] = useState(false);
  const isSelected = directory.path === selected;
  const Icon = open ? FolderOpen : Folder;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-current={isSelected}
        className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left hover:bg-accent aria-current:font-medium"
        onClick={() => {
          setOpen(!open);
          onSelect(directory.path);
        }}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="break-all">{directory.name || '/'}</span>
        {isSelected && <Check aria-hidden className="size-4 shrink-0" />}
      </button>
      {open && (
        <div className="pl-5">
          <DirectoryContent directory={directory} selected={selected} onSelect={onSelect} />
        </div>
      )}
    </li>
  );
}
