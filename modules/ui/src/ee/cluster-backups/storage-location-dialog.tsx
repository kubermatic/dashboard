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

import {Combobox, Field, Input} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {createClusterBackupStorageLocation, patchClusterBackupStorageLocation, type CbslBody} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {fromYaml, toYaml, YamlField, yamlText} from '@/components/yaml-field';
import {useAdminSettings} from '@/data/settings';
import {notify} from '@/lib/notify';
import {required, resourceName} from '@/lib/validation';
import {duration, storageLocationsKey, SYNC_PERIOD_HINT, type StorageLocation} from './data';
import {CheckboxField} from './checkbox-field';

const CHECKSUM_ALGORITHMS = ['CRC32', 'CRC32C', 'SHA1', 'SHA256'];
const CONFIG_FIELDS = ['region', 's3Url', 'checksumAlgorithm'];
const DNS_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const INVALID_REGION = 'Region must be a valid DNS name.';
const INVALID_URL = 'Endpoint URL must start with http:// or https:// and contain a valid DNS host.';

type S3Config = Record<string, string>;

const isRegion = (value: string): boolean => !value || DNS_NAME.test(value);

function isEndpoint(value: string): boolean {
  if (!value.trim()) {
    return true;
  }
  try {
    const {protocol, hostname} = new URL(value.trim());
    return ['http:', 'https:'].includes(protocol) && DNS_NAME.test(hostname);
  } catch {
    return false;
  }
}

const readConfig = (yaml: string): S3Config | undefined => fromYaml<{config?: S3Config}>(yaml)?.config;

const customConfig = required.pipe(yamlText).superRefine((yaml, context) => {
  let config: S3Config | undefined;
  try {
    config = readConfig(yaml);
  } catch {
    return; // yamlText explains it.
  }
  if (!isRegion(`${config?.region ?? ''}`)) {
    context.addIssue({code: 'custom', message: INVALID_REGION});
  }
  if (!isEndpoint(`${config?.s3Url ?? ''}`)) {
    context.addIssue({code: 'custom', message: INVALID_URL});
  }
});

const common = {
  name: z.string(),
  bucket: required,
  prefix: z.string(),
  caCert: z.string(),
  accessKeyId: z.string(),
  secretAccessKey: z.string(),
  backupSyncPeriod: duration,
  region: z.string(),
  s3Url: z.string(),
  checksumAlgorithm: z.string(),
  customConfig: z.string(),
};

// Either the YAML or the fields are used, so only one of them is validated.
const schemaFor = (nameRule: z.ZodString) =>
  z.discriminatedUnion('isCustom', [
    z.object({...common, name: nameRule, isCustom: z.literal(true), customConfig}),
    z.object({
      ...common,
      name: nameRule,
      isCustom: z.literal(false),
      region: z.string().refine(isRegion, INVALID_REGION),
      s3Url: z.string().refine(isEndpoint, INVALID_URL),
    }),
  ]);
const createSchema = schemaFor(resourceName('Name'));
const editSchema = schemaFor(z.string());

type Values = z.infer<typeof createSchema>;

/** Leaves out what is empty. */
const configOf = ({region, s3Url, checksumAlgorithm}: Values): S3Config =>
  Object.fromEntries(
    Object.entries({region: region.trim(), s3Url: s3Url.trim(), checksumAlgorithm}).filter(([, value]) => value),
  );

interface StorageLocationDialogProps {
  projectId: string;
  location?: StorageLocation;
  onClose: () => void;
}

/** Edits the given storage location, or creates a new one. */
export function StorageLocationDialog({projectId, location, onClose}: StorageLocationDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {clusterBackupOptions} = useAdminSettings();
  const {objectStorage, backupSyncPeriod, config} = location?.spec ?? {};
  // The fields would drop other settings, so those are edited as YAML.
  const isCustom = Object.keys(config ?? {}).some(key => !CONFIG_FIELDS.includes(key));
  const form = useForm<Values>({
    resolver: zodResolver(location ? editSchema : createSchema),
    defaultValues: {
      name: location?.name ?? '',
      bucket: objectStorage?.bucket ?? '',
      prefix: objectStorage?.prefix ?? '',
      caCert: objectStorage?.caCert ?? '',
      accessKeyId: '',
      secretAccessKey: '',
      backupSyncPeriod: backupSyncPeriod ?? '0',
      region: config?.region ?? '',
      s3Url: config?.s3Url ?? '',
      checksumAlgorithm: location
        ? (config?.checksumAlgorithm ?? '')
        : (clusterBackupOptions?.defaultChecksumAlgorithm ?? 'CRC32'),
      isCustom,
      customConfig: isCustom ? toYaml({config}) : '',
    },
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const showYaml = useWatch({control: form.control, name: 'isCustom'});

  const save = useMutation({
    mutationFn: async (values: Values) => {
      const body = {
        name: values.name,
        cbslSpec: {
          objectStorage: {bucket: values.bucket, prefix: values.prefix, caCert: values.caCert},
          backupSyncPeriod: values.backupSyncPeriod || null,
          config: values.isCustom ? readConfig(values.customConfig) : configOf(values),
          provider: 'aws',
        },
        credentials: {accessKeyId: values.accessKeyId, secretAccessKey: values.secretAccessKey},
        // The API describes the certificate and the duration differently.
      } as unknown as CbslBody;
      const path = {project_id: projectId};
      const {data} = location
        ? await patchClusterBackupStorageLocation({
            path: {...path, cbsl_name: location.name!},
            body,
            throwOnError: true,
          })
        : await createClusterBackupStorageLocation({path, body, throwOnError: true});
      return data?.name ?? values.name;
    },
    onSuccess: name => {
      notify.success(`${location ? 'Edited' : 'Created'} the ${name} backup storage location`);
      void queryClient.invalidateQueries({queryKey: storageLocationsKey(projectId)});
      onClose();
    },
  });

  const text = (name: keyof typeof common, label: string, description?: string, isRequired = false): ReactNode => (
    <Field label={label} description={description} required={isRequired} error={errors[name]?.message}>
      <Input autoComplete="off" {...form.register(name)} />
    </Field>
  );
  const keepHint = location && 'Leave both keys empty to keep the current ones.';

  return (
    <FormDialog
      title={`${location ? 'Edit' : 'Create'} Backup Storage Location`}
      submitLabel={location ? 'Save Changes' : 'Create'}
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <Field
        label="Name"
        description="The name of the created backup storage location."
        required
        error={errors.name?.message}
      >
        <Input autoComplete="off" readOnly={!!location} {...form.register('name')} />
      </Field>
      {text('bucket', 'Bucket', 'The bucket in which to store backups.', true)}
      {text('prefix', 'Prefix', 'Prefix is the path inside a bucket to use for backup storage.')}
      {text('caCert', 'CA Certificate', 'base64 encoded CA bundle to be used when verifying TLS connections')}
      <Field label="Access Key ID" description={keepHint}>
        <Input type="password" autoComplete="off" {...form.register('accessKeyId')} />
      </Field>
      <Field label="Secret Access Key" description={keepHint}>
        <Input type="password" autoComplete="new-password" {...form.register('secretAccessKey')} />
      </Field>
      {text('backupSyncPeriod', 'Backup Sync Period', SYNC_PERIOD_HINT)}
      <Controller
        control={form.control}
        name="isCustom"
        render={({field}) => (
          <CheckboxField
            label="Add custom config"
            checked={field.value}
            onChange={checked => {
              field.onChange(checked);
              form.setValue('customConfig', toYaml({config: location ? (config ?? {}) : configOf(form.getValues())}));
            }}
          />
        )}
      />
      {showYaml ? (
        <Controller
          control={form.control}
          name="customConfig"
          render={({field}) => (
            <YamlField
              label="values.yaml"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.customConfig?.message}
              required
            />
          )}
        />
      ) : (
        <>
          {text('region', 'Region', 'The AWS region where the bucket is located.')}
          {text('s3Url', 'Endpoint URL', 'Specify the AWS S3 URL here.')}
          <Field label="Default Checksum Algorithm" description="Leave empty to disable the checksum.">
            <Controller
              control={form.control}
              name="checksumAlgorithm"
              render={({field}) => (
                <Combobox
                  options={CHECKSUM_ALGORITHMS}
                  value={field.value || null}
                  clearable
                  onValueChange={value => field.onChange(value ?? '')}
                />
              )}
            />
          </Field>
        </>
      )}
    </FormDialog>
  );
}
