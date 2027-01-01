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
import {Alert, Button, Field, KeyValueEditor, MultiCombobox, RadioGroup, RadioGroupItem} from '@kubermatic/ui-kit';
import {Plus, RefreshCw, Trash2} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {useController, useFormContext, useWatch} from 'react-hook-form';
import {RowAction} from '@/components/action-button';
import {CheckField, NumberField, TextField} from '@/components/form-fields';
import {useAdmissionPlugins} from './data';
import type {SpecRules} from './rules';
import {
  DEFAULT_NODE_SELECTOR,
  EVENT_RATE_LIMIT,
  LIMIT_TYPES,
  NEW_LIMIT,
  POD_NODE_SELECTOR,
  POD_SECURITY_POLICY,
  type SpecValues,
} from './values';

interface Form {
  cluster: SpecValues;
}

const LIMITS = [
  ['qps', 'QPS'],
  ['burst', 'Burst'],
  ['cacheSize', 'Cache Size'],
] as const;

/** "PodNodeSelector" becomes "Pod Node Selector". */
export const pluginName = (plugin: string): string => plugin.replace(/([a-z])([A-Z])/g, '$1 $2');

export function AdmissionPluginFields({rules, version}: {rules: SpecRules; version: string}): ReactNode {
  const {control, setValue} = useFormContext<Form>();
  const [selected, limits] = useWatch({control, name: ['cluster.admissionPlugins', 'cluster.eventRateLimits']});
  const available = useAdmissionPlugins(version);
  const {eventRateLimit} = rules;

  const change = (next: string[]): void => {
    const enforced = [
      ...(rules.podSecurityPolicyEnforced ? [POD_SECURITY_POLICY] : []),
      ...(eventRateLimit.enforced ? [EVENT_RATE_LIMIT] : []),
    ];
    setValue('cluster.admissionPlugins', [...new Set([...enforced, ...next])], {shouldDirty: true});
    if (next.includes(EVENT_RATE_LIMIT) && Object.keys(limits).length === 0) {
      setValue('cluster.eventRateLimits', eventRateLimit.defaults ?? {namespace: NEW_LIMIT});
    }
  };

  return (
    <>
      <Field label="Admission Plugins">
        <MultiCombobox
          options={[...new Set([...available, ...selected])].map(plugin => ({
            value: plugin,
            label: pluginName(plugin),
          }))}
          value={selected}
          onValueChange={change}
        />
      </Field>
      {selected.includes(POD_SECURITY_POLICY) && (
        <Alert tone="warning">
          {rules.podSecurityPolicyEnforced &&
            'Pod Security Policy is enforced by your admin in the chosen datacenter. '}
          An active Pod Security Policy means that a lot of Pod specifications, Operators and Helm charts will not work
          out of the box. Enabling Pod Security Policy is not recommended since this is a deprecated feature that will
          be removed with Kubernetes v1.25.{' '}
          <a
            className="underline"
            href="https://kubernetes.io/blog/2022/08/23/kubernetes-v1-25-release/#pod-security-changes"
            target="_blank"
            rel="noopener noreferrer"
          >
            Learn more
          </a>
        </Alert>
      )}
      {selected.includes(POD_NODE_SELECTOR) && <PodNodeSelectorField />}
      {selected.includes(EVENT_RATE_LIMIT) && <EventRateLimitFields enforced={eventRateLimit.enforced} />}
    </>
  );
}

function PodNodeSelectorField(): ReactNode {
  const {control} = useFormContext<Form>();
  const {field} = useController({control, name: 'cluster.podNodeSelectors'});
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Pod Node Selector Configuration</legend>
      <p className="text-xs text-muted-foreground">
        Namespace <b>{DEFAULT_NODE_SELECTOR}</b> requires nodes with the labels defined in the Label Selector to start
        the cluster. The labels are enforced.
      </p>
      <KeyValueEditor
        value={field.value}
        onValueChange={field.onChange}
        keyPlaceholder="Namespace"
        valuePlaceholder="Label Selector"
        addLabel="Add Node Selector"
      />
    </fieldset>
  );
}

function EventRateLimitFields({enforced}: {enforced: boolean}): ReactNode {
  const {control, setValue, getFieldState, formState} = useFormContext<Form>();
  const limits = useWatch({control, name: 'cluster.eventRateLimits'});
  // Shows the error also when a limit was removed.
  const error = getFieldState('cluster.eventRateLimits', formState).error?.message;
  const used = LIMIT_TYPES.filter(([type]) => limits[type]);
  const set = (next: typeof limits): void =>
    setValue('cluster.eventRateLimits', next, {shouldDirty: true, shouldValidate: !!error});

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">Event Rate Limit Configuration</legend>
      {enforced && <p className="text-xs text-muted-foreground">Enforced by your admin and cannot be changed.</p>}
      {used.map(([type, name]) => (
        <fieldset key={type} className="flex flex-wrap items-end gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{name}</legend>
          {LIMITS.map(([limit, label]) => (
            <div key={limit} className="min-w-28 flex-1">
              <NumberField
                control={control}
                name={`cluster.eventRateLimits.${type}.${limit}`}
                label={label}
                required
                min={1}
                integer
                disabled={enforced}
              />
            </div>
          ))}
          <RowAction
            label={`Delete ${name} limit`}
            icon={<Trash2 />}
            allowed={!enforced && used.length > 1}
            reason={enforced ? 'Enforced by your admin.' : 'At least one limit is required.'}
            onClick={() => {
              const rest = {...limits};
              delete rest[type];
              set(rest);
            }}
          />
        </fieldset>
      ))}
      {!enforced && used.length < LIMIT_TYPES.length && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Add limit for:</span>
          {LIMIT_TYPES.filter(([type]) => !limits[type]).map(([type, name]) => (
            <Button
              key={type}
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Add ${name} limit`}
              onClick={() => set({...limits, [type]: NEW_LIMIT})}
            >
              <Plus />
              {name}
            </Button>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </fieldset>
  );
}

const POLICIES = [
  ['', 'custom', 'Sets up cluster with a metadata audit policy that can be edited after the cluster has been created.'],
  ['metadata', 'metadata', 'Logs metadata for all requests received by the Kubernetes API.'],
  [
    'minimal',
    'minimal',
    'Logs extended information about key security concerns like workload modifications and access to sensitive information.',
  ],
  [
    'recommended',
    'recommended',
    'Logs extended information about key security concerns and metadata for all other requests. Recommended for best security coverage.',
  ],
] as const;

export function AuditFields({rules}: {rules: SpecRules}): ReactNode {
  const {control} = useFormContext<Form>();
  const {field: policy} = useController({control, name: 'cluster.auditPolicy'});
  const [logging, webhook] = useWatch({control, name: ['cluster.auditLogging', 'cluster.auditWebhook']});
  const {auditWebhookEnforced, auditWebhookHidden, auditEnforced} = rules;
  return (
    <>
      <CheckField
        control={control}
        name="cluster.auditLogging"
        label="Audit Logging"
        disabled={auditEnforced}
        description={
          (auditEnforced ? 'Enforced by your admin in the chosen datacenter and cannot be changed. ' : '') +
          'Records requests received by the Kubernetes API of this cluster. Logs are collected by a fluent-bit sidecar in the control plane.'
        }
      />
      {logging && (
        <Nested>
          <Field label="Audit Policy Preset">
            <RadioGroup
              aria-label="Audit Policy Preset"
              value={policy.value}
              onValueChange={next => policy.onChange(String(next))}
            >
              {POLICIES.map(([value, label, description]) => (
                <RadioGroupItem key={value} value={value}>
                  <span className="flex flex-col">
                    {label}
                    <span className="text-xs text-muted-foreground">{description}</span>
                  </span>
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </Field>
          {!auditWebhookHidden &&
            (auditWebhookEnforced ? (
              <Alert title="Audit Webhook Backend">
                Enforced by your admin in the chosen datacenter and cannot be changed. Audit logs are sent with the
                secret{' '}
                <b>
                  {auditWebhookEnforced.namespace}/{auditWebhookEnforced.secret}
                </b>
                {auditWebhookEnforced.backoff && ` and an initial backoff of ${auditWebhookEnforced.backoff}`}.
              </Alert>
            ) : (
              <CheckField
                control={control}
                name="cluster.auditWebhook"
                label="Audit Webhook Backend"
                description="Ships audit logs to an external webhook backend, configured from a secret in this cluster."
              />
            ))}
          {!auditWebhookHidden && !auditWebhookEnforced && webhook && (
            <Nested>
              <TextField control={control} name="cluster.webhookSecret" label="Secret Name" required />
              <TextField control={control} name="cluster.webhookNamespace" label="Secret Namespace" required />
              <TextField
                control={control}
                name="cluster.webhookBackoff"
                label="Initial Backoff"
                description="Leave empty to use the default value. Default value is 10s."
              />
            </Nested>
          )}
        </Nested>
      )}
    </>
  );
}

/** Fields that belong to the option above them. */
export function Nested({children}: {children: ReactNode}): ReactNode {
  return <div className="flex min-w-0 flex-col gap-4 border-l pl-4">{children}</div>;
}

function newEncryptionKey(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
}

/** With `optional`, the cluster has a key already and the field changes it. */
export function EncryptionFields({optional}: {optional?: boolean}): ReactNode {
  const {control, setValue} = useFormContext<Form>();
  const enabled = useWatch({control, name: 'cluster.encryption'});
  return (
    <>
      <CheckField
        control={control}
        name="cluster.encryption"
        label="Encryption at Rest"
        description="Encrypts Kubernetes secrets at rest in etcd with a secretbox key. Enabling it or changing the key runs a job that re-encrypts all affected resources."
      />
      {enabled && (
        <Nested>
          <TextField
            control={control}
            name="cluster.encryptionKey"
            label="Encryption Key"
            secret
            required={!optional}
            placeholder="Base64-encoded 32-byte encryption key"
            description="Provide a base64-encoded 32-byte encryption key or use the generate button."
          />
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() =>
              setValue('cluster.encryptionKey', newEncryptionKey(), {shouldDirty: true, shouldValidate: true})
            }
          >
            <RefreshCw />
            Generate encryption key
          </Button>
        </Nested>
      )}
    </>
  );
}
