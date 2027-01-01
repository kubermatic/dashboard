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

import {Button, DescriptionItem, DescriptionList, ErrorState, Section, Spinner} from '@kubermatic/ui-kit';
import {KeyRound, Settings} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {
  createOrUpdateMeteringConfigurations,
  createOrUpdateMeteringCredentials,
  type MeteringConfiguration,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, TextField} from '@/components/form-fields';
import {notify} from '@/lib/notify';
import {required, resourceName} from '@/lib/validation';
import {CONFIGURATION, useMeteringConfiguration} from './data';

export function Configuration(): ReactNode {
  const configuration = useMeteringConfiguration();
  const [open, setOpen] = useState<'configuration' | 'credentials'>();
  const close = (): void => setOpen(undefined);
  const {data} = configuration;
  return (
    <Section
      title="Configuration"
      actions={
        <>
          <Button variant="outline" onClick={() => setOpen('credentials')}>
            <KeyRound />
            Edit Credentials
          </Button>
          <Button disabled={!data} onClick={() => setOpen('configuration')}>
            <Settings />
            Configure Metering
          </Button>
        </>
      }
    >
      {data ? (
        <DescriptionList>
          <DescriptionItem term="Enabled">{data.enabled ? 'Yes' : 'No'}</DescriptionItem>
          <DescriptionItem term="Storage Class Name">{data.storageClassName || '–'}</DescriptionItem>
          <DescriptionItem term="Storage Size">{data.storageSize || '–'}</DescriptionItem>
        </DescriptionList>
      ) : configuration.error ? (
        <ErrorState error={configuration.error} onRetry={() => void configuration.refetch()} />
      ) : (
        <Spinner label="Loading the configuration" />
      )}
      {open === 'credentials' && <CredentialsDialog onClose={close} />}
      {open === 'configuration' && data && <ConfigurationDialog configuration={data} onClose={close} />}
    </Section>
  );
}

const configurationSchema = z.object({
  enabled: z.boolean(),
  storageClassName: resourceName('Storage Class Name'),
  storageSize: required,
});

interface ConfigurationDialogProps {
  configuration: MeteringConfiguration;
  onClose: () => void;
}

function ConfigurationDialog({configuration, onClose}: ConfigurationDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(configurationSchema),
    defaultValues: {
      enabled: !!configuration.enabled,
      storageClassName: configuration.storageClassName ?? '',
      storageSize: configuration.storageSize ?? '',
    },
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: (body: z.infer<typeof configurationSchema>) =>
      // The API description lacks the body.
      createOrUpdateMeteringConfigurations({body: body as never, throwOnError: true}),
    onSuccess: () => {
      notify.success('Updated metering configuration');
      void queryClient.invalidateQueries({queryKey: CONFIGURATION});
      onClose();
    },
  });
  return (
    <FormDialog
      title="Configure Metering"
      submitLabel="Save Configuration"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <CheckField control={control} name="enabled" label="Enable Metering" />
      <TextField control={control} name="storageClassName" label="Storage Class Name" required />
      <TextField control={control} name="storageSize" label="Storage Size" required />
    </FormDialog>
  );
}

const credentialsSchema = z.object({
  accessKey: required,
  secretKey: required,
  bucketName: required,
  endpoint: required,
});

function CredentialsDialog({onClose}: {onClose: () => void}): ReactNode {
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(credentialsSchema),
    defaultValues: {accessKey: '', secretKey: '', bucketName: '', endpoint: ''},
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: (body: z.infer<typeof credentialsSchema>) =>
      // The API description lacks the body.
      createOrUpdateMeteringCredentials({body: body as never, throwOnError: true}),
    onSuccess: () => {
      notify.success('Updated metering credentials');
      onClose();
    },
  });
  return (
    <FormDialog
      title="Edit Credentials"
      submitLabel="Save Credentials"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <TextField control={control} name="accessKey" label="S3 Access Key" required />
      <TextField control={control} name="secretKey" label="S3 Access Secret" secret required />
      <TextField control={control} name="bucketName" label="S3 Bucket Name" required />
      <TextField control={control} name="endpoint" label="S3 Endpoint" required />
    </FormDialog>
  );
}
