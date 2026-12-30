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

import {Checkbox, Field, Input, Textarea, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type FormEvent, type ReactNode} from 'react';
import {patchClusterV2, type Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {clusterKey} from '@/data/clusters';
import {getProvider, providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {credentialErrors, CREDENTIAL_FORMS, fieldsOf, toCloudSpec, type CredentialField} from './provider-settings';

interface ProviderSettingsDialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

/** Replaces the credentials of the cloud provider. The API never returns the current ones. */
export function ProviderSettingsDialog({projectId, cluster, onClose}: ProviderSettingsDialogProps): ReactNode {
  const provider = getProvider(cluster)!;
  const forms = CREDENTIAL_FORMS[provider] ?? [];
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(forms[0]?.title ?? '');
  const [withExtra, setWithExtra] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const form = forms.find(form => form.title === title)!;
  const fields = fieldsOf(form, withExtra);
  const errors = credentialErrors(fields, values);

  const save = useMutation({
    mutationFn: () =>
      patchClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {spec: {cloud: toCloudSpec(provider, form, fields, values)}},
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Updated the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      onClose();
    },
  });

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length === 0) {
      save.mutate();
    }
  };

  const render = (field: CredentialField): ReactNode => (
    <Credential
      key={field.name}
      field={field}
      value={values[field.name] ?? ''}
      required={!field.optional && !(field.alternative && values[field.alternative])}
      disabled={!!field.alternative && !!values[field.alternative]}
      error={submitted ? errors[field.name] : undefined}
      onChange={value => setValues(current => ({...current, [field.name]: value}))}
    />
  );

  return (
    <FormDialog
      title="Provider Settings"
      description={
        <>
          Edit {providerName(provider)} provider settings of <b>{cluster.name}</b> cluster
        </>
      }
      submitLabel="Save Changes"
      submitId="km-edit-cluster-dialog-edit-btn"
      busy={save.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {forms.length > 1 && (
        <ToggleGroup
          aria-label="Kind of credentials"
          value={[title]}
          onValueChange={([next]) => {
            if (next) {
              setTitle(next as string);
              setValues({});
              setSubmitted(false);
            }
          }}
        >
          {forms.map(({title}) => (
            <ToggleGroupItem key={title} value={title}>
              {title}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {form.description && <p className="text-sm text-muted-foreground">{form.description}</p>}
      {form.fields.map(render)}
      {form.extra && (
        <div className="flex flex-col gap-1">
          <label className="flex w-fit items-center gap-2 text-sm">
            <Checkbox checked={withExtra} onCheckedChange={setWithExtra} />
            {form.extra.label}
          </label>
          {form.extra.description && <p className="text-xs text-muted-foreground">{form.extra.description}</p>}
        </div>
      )}
      {withExtra && form.extra?.fields.map(render)}
    </FormDialog>
  );
}

interface CredentialProps {
  field: CredentialField;
  value: string;
  required: boolean;
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
}

function Credential({field, value, required, disabled, error, onChange}: CredentialProps): ReactNode {
  return (
    <Field label={field.label} description={field.description} required={required} error={error}>
      {field.multiline ? (
        <Textarea
          rows={8}
          spellCheck={false}
          autoComplete="off"
          className="font-mono text-xs"
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      ) : (
        <Input
          type={field.secret ? 'password' : 'text'}
          autoComplete={field.secret ? 'new-password' : 'off'}
          disabled={disabled}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
