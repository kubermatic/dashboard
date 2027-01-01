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

import {Alert, Combobox, Field} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {createDc, patchDc, type Datacenter, type DatacenterSpec} from '@/api/generated';
import {
  CheckField,
  NumberField,
  SelectField,
  TagsField,
  TextField,
  toOptions,
  YamlFormField,
} from '@/components/form-fields';
import {FormDialog} from '@/components/form-dialog';
import {Flag, ProviderLogo} from '@/components/logos';
import {fromYaml, toYaml, yamlText} from '@/components/yaml-field';
import {DATACENTERS, useSeedNames} from '@/data/datacenters';
import {deprecation, PROVIDER_KEYS, providerName} from '@/lib/clusters';
import {replacePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';
import {displayName, required} from '@/lib/validation';
import {COUNTRIES} from './countries';

const DOMAIN = /^(?!-)[A-Za-z0-9-]+([-.][a-z0-9]+)*\.[A-Za-z]{2,6}$/;
const limit = z.number('Required').min(0);

const schema = z
  .object({
    name: displayName,
    provider: required,
    seed: required,
    country: required,
    location: required,
    requiredEmails: z.array(z.string()).refine(domains => domains.every(domain => DOMAIN.test(domain)), {
      error: 'Input has to be a valid domain like kubermatic.com',
    }),
    enforcePodSecurityPolicy: z.boolean(),
    enforceAuditLogging: z.boolean(),
    enforceWebhook: z.boolean(),
    webhook: z.object({name: z.string(), namespace: z.string(), backoff: z.string()}),
    filter: z.object({minCPU: limit, maxCPU: limit, minRAM: limit, maxRAM: limit, enableGPU: z.boolean()}),
    enableConfigDrive: z.boolean(),
    config: yamlText,
  })
  .superRefine((values, context) => {
    if (!values.enforceAuditLogging || !values.enforceWebhook) {
      return;
    }
    for (const field of ['name', 'namespace'] as const) {
      if (!values.webhook[field]) {
        context.addIssue({code: 'custom', path: ['webhook', field], message: 'Required'});
      }
    }
  });

type Values = z.infer<typeof schema>;
type ProviderKey = (typeof PROVIDER_KEYS)[number];

function toValues(datacenter?: Datacenter): Values {
  const spec = datacenter?.spec ?? {};
  const webhook = spec.enforcedAuditWebhookSettings;
  const config = spec[spec.provider as ProviderKey];
  return {
    name: datacenter?.metadata?.name ?? '',
    provider: spec.provider ?? '',
    seed: spec.seed ?? '',
    country: spec.country ?? '',
    location: spec.location ?? '',
    requiredEmails: spec.requiredEmails ?? [],
    enforcePodSecurityPolicy: !!spec.enforcePodSecurityPolicy,
    enforceAuditLogging: !!spec.enforceAuditLogging,
    enforceWebhook: !!webhook,
    webhook: {
      name: webhook?.auditWebhookConfig?.name ?? '',
      namespace: webhook?.auditWebhookConfig?.namespace ?? '',
      backoff: webhook?.auditWebhookInitialBackoff ?? '',
    },
    filter: {
      minCPU: spec.machineFlavorFilter?.minCPU ?? 0,
      maxCPU: spec.machineFlavorFilter?.maxCPU ?? 0,
      minRAM: spec.machineFlavorFilter?.minRAM ?? 0,
      maxRAM: spec.machineFlavorFilter?.maxRAM ?? 0,
      enableGPU: !!spec.machineFlavorFilter?.enableGPU,
    },
    enableConfigDrive: !!spec.openstack?.enableConfigDrive,
    config: config && Object.keys(config).length > 0 ? toYaml(config) : '',
  };
}

function toSpec(values: Values, old?: DatacenterSpec): Record<string, unknown> {
  const {provider, webhook, filter} = values;
  // A filter replaces the global one, even if it filters nothing. So do not add one that nobody asked for.
  const hasFilter = !!old?.machineFlavorFilter || Object.values(filter).some(Boolean);
  const config = {
    ...fromYaml<object>(values.config),
    ...(provider === 'openstack' && {enableConfigDrive: values.enableConfigDrive}),
  };
  return {
    provider,
    seed: values.seed,
    country: values.country,
    location: values.location,
    requiredEmails: values.requiredEmails,
    enforcePodSecurityPolicy: values.enforcePodSecurityPolicy,
    enforceAuditLogging: values.enforceAuditLogging,
    enforcedAuditWebhookSettings:
      values.enforceAuditLogging && values.enforceWebhook
        ? {
            auditWebhookConfig: {name: webhook.name, namespace: webhook.namespace},
            auditWebhookInitialBackoff: webhook.backoff,
          }
        : null,
    machineFlavorFilter: hasFilter ? filter : null,
    [provider]: replacePatch(config, old?.[provider as ProviderKey]),
  };
}

/** Edits the given datacenter, or adds a new one. */
export function DatacenterDialog({datacenter, onClose}: {datacenter?: Datacenter; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const seeds = useSeedNames().data ?? [];
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: toValues(datacenter),
    mode: 'onTouched',
  });
  const [provider, auditLogging, webhook] = useWatch({
    control,
    name: ['provider', 'enforceAuditLogging', 'enforceWebhook'],
  });
  const notice = deprecation(provider);

  const save = useMutation({
    mutationFn: async (values: Values): Promise<string> => {
      const {name} = values;
      const spec = toSpec(values, datacenter?.spec);
      if (datacenter) {
        // The path contains the old name, because the name can change.
        const path = {seed_name: values.seed, dc: datacenter.metadata?.name ?? ''};
        await patchDc({path, body: {metadata: {name}, spec}, throwOnError: true});
        return `Updated the ${name} datacenter`;
      }
      await createDc({path: {seed_name: values.seed}, body: {name, spec}, throwOnError: true});
      return `Created the ${name} datacenter`;
    },
    onSuccess: message => {
      notify.success(message);
      void queryClient.invalidateQueries({queryKey: DATACENTERS});
      onClose();
    },
  });

  return (
    <FormDialog
      title={datacenter ? 'Edit Datacenter' : 'Add Datacenter'}
      description={
        datacenter && (
          <>
            Edit <b>{datacenter.metadata?.name}</b> datacenter
          </>
        )
      }
      submitLabel={datacenter ? 'Save Changes' : 'Add Datacenter'}
      submitId="km-add-dc-save-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <TextField control={control} name="name" label="Name" id="km-add-dc-name-input" required />
      <SelectField
        control={control}
        name="provider"
        label="Provider"
        id="km-add-dc-provider-input"
        required
        disabled={!!datacenter}
        options={toOptions(PROVIDER_KEYS, providerName)}
        renderOption={({value}) => <ProviderLogo provider={value} />}
      />
      {notice && <Alert tone="warning">{notice}</Alert>}
      <SelectField
        control={control}
        name="seed"
        label="Seed"
        id="km-add-dc-seed-input"
        required
        disabled={!!datacenter}
        options={toOptions(seeds)}
      />
      <Controller
        control={control}
        name="country"
        render={({field, fieldState}) => (
          <div id="km-add-dc-country-input">
            <Field label="Country" required error={fieldState.error?.message}>
              <Combobox
                options={COUNTRIES}
                renderItem={({value, label}) => (
                  <span className="flex items-center gap-2">
                    <Flag country={value} />
                    {label}
                  </span>
                )}
                value={field.value || null}
                onValueChange={value => field.onChange(value ?? '')}
              />
            </Field>
          </div>
        )}
      />
      <TextField control={control} name="location" label="Location" id="km-add-dc-location-input" required />
      <TagsField control={control} name="requiredEmails" label="Required Emails" />
      <CheckField
        control={control}
        name="enforcePodSecurityPolicy"
        label="Enforce Pod Security Policy"
        description="Enabling Pod Security Policy is not recommended since this is a deprecated feature that will be removed with Kubernetes v1.25."
      />
      <CheckField control={control} name="enforceAuditLogging" label="Enforce Audit Logging" />
      {auditLogging && (
        <CheckField
          control={control}
          name="enforceWebhook"
          label="Audit Webhook Backend"
          description="Configure webhook backend for audit logging functionality. This enforces webhook backend for audit logs of all the clusters within the DC, ignoring cluster-specific settings."
        />
      )}
      {auditLogging && webhook && (
        <>
          <TextField control={control} name="webhook.name" label="Secret Name" required />
          <TextField control={control} name="webhook.namespace" label="Secret Namespace" required />
          <TextField
            control={control}
            name="webhook.backoff"
            label="Initial Backoff"
            description="Leave empty to use the default value. Default value is 10s."
          />
        </>
      )}
      <fieldset className="flex flex-col gap-4">
        <legend className="text-sm font-medium">Resource Filter</legend>
        <p className="text-xs text-muted-foreground">
          Hides machine sizes that do not meet the specified conditions in wizard and edit dialogs. Set limit to 0 for
          the respective limit to be disabled. Datacenter level resource filter values will have higher precedence over
          global settings.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField control={control} name="filter.minCPU" label="Min CPU" min={0} integer required />
          <NumberField control={control} name="filter.maxCPU" label="Max CPU" min={0} integer required />
          <NumberField control={control} name="filter.minRAM" label="Min RAM (GB)" min={0} integer required />
          <NumberField control={control} name="filter.maxRAM" label="Max RAM (GB)" min={0} integer required />
        </div>
        <CheckField control={control} name="filter.enableGPU" label="Enable GPU" />
      </fieldset>
      {provider === 'openstack' && (
        <CheckField
          control={control}
          name="enableConfigDrive"
          label="Enable Config Drive"
          description="Enabling Config Drive will enforce it for all newly created machine deployments using this datacenter."
        />
      )}
      <YamlFormField
        control={control}
        name="config"
        label="Provider Configuration"
        description="If not specified default configuration will be used."
      />
    </FormDialog>
  );
}
