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

import {Alert, Spinner} from '@kubermatic/ui-kit';
import {useEffect, useState, type ReactNode} from 'react';
import {useFormContext, useWatch, type FieldValues} from 'react-hook-form';
import {
  listProjectEksRegions,
  validateProjectAksCredentials,
  validateProjectEksCredentials,
  validateProjectGkeCredentials,
} from '@/api/generated';
import {CheckField, SelectField, TextField, toOptions} from '@/components/form-fields';
import {useProjectId} from '@/data/projects';
import {useLookup} from '../providers/cloud';
import {LookupField} from '../providers/lookup-field';
import {usePresetNames} from './data';
import {LoadFile} from './load-file';
import {credentialHeaders, credentialRules, schemaOf, type CloudName, type Credentials} from './requests';

const DEFAULT_REGION = 'eu-central-1';
const TYPING_PAUSE = 500;

/** Follows a value after the user stops typing. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

export type Headers = Record<string, string>;
type Load = (options: {
  path: {project_id: string};
  headers?: Headers;
  signal: AbortSignal;
  throwOnError: true;
}) => Promise<{data: unknown}>;

const VALIDATE: Record<CloudName, Load> = {
  aks: validateProjectAksCredentials,
  eks: validateProjectEksCredentials,
  gke: validateProjectGkeCredentials,
};

/** Loads something of a provider in the project. Without headers it waits. */
export function useProviderLookup<T>(name: string, load: Load, headers?: Headers) {
  const projectId = useProjectId();
  return useLookup<T>(
    [name, projectId, headers],
    headers && (options => load({path: {project_id: projectId}, headers, ...options})),
  );
}

export interface CheckedCredentials {
  /** The headers for requests. Undefined until the credentials are complete and accepted. */
  headers?: Headers;
  /** All fields are filled in, but the check is not finished or failed. */
  waiting: boolean;
  checking: boolean;
  error?: Error | null;
}

/** Checks the credentials at the provider. A preset is not checked. */
export function useCredentials(provider: CloudName, credentials: Credentials): CheckedCredentials {
  const complete = schemaOf(({credentials}: {credentials: Credentials}) =>
    credentialRules(provider, credentials),
  ).safeParse({credentials}).success;
  const current = complete ? JSON.stringify(credentialHeaders(provider, credentials)) : '';
  const settled = useSettled(current);
  const manual = complete && !credentials.preset;
  const headers = complete ? (JSON.parse(current) as Headers) : undefined;
  const check = useProviderLookup<unknown>(
    `${provider}-credentials`,
    VALIDATE[provider],
    manual && settled === current ? headers : undefined,
  );
  // A later check may fail for other reasons.
  const accepted = complete && (!manual || (settled === current && check.dataUpdatedAt > 0));
  return {
    headers: accepted ? headers : undefined,
    waiting: complete && !accepted,
    checking: manual && !check.error && !accepted,
    error: manual && settled === current ? check.error : undefined,
  };
}

interface CredentialsFieldsProps {
  provider: CloudName;
  check: CheckedCredentials;
}

/** Fields for a preset or credentials. Needs a form with the value `credentials`. */
export function CredentialsFields({provider, check}: CredentialsFieldsProps): ReactNode {
  const {control} = useFormContext<{credentials: Credentials}>();
  const [preset, useAssumeRole] = useWatch({control, name: ['credentials.preset', 'credentials.useAssumeRole']});
  return (
    <>
      <PresetField name="credentials.preset" provider={provider} />
      {!preset && provider === 'aks' && (
        <>
          <TextField
            control={control}
            name="credentials.tenantID"
            label="Tenant ID"
            description={<CreateHint what="Enter Azure Tenant ID." href={AZURE_DOCS} />}
            required
          />
          <TextField
            control={control}
            name="credentials.subscriptionID"
            label="Subscription ID"
            description={<CreateHint what="Enter Azure Subscription ID." href={AZURE_DOCS} />}
            required
          />
          <TextField
            control={control}
            name="credentials.clientID"
            label="Client ID"
            description={<CreateHint what="Enter Azure Client ID." href={AZURE_DOCS} />}
            required
          />
          <TextField
            control={control}
            name="credentials.clientSecret"
            label="Client Secret"
            description={<CreateHint what="Enter Azure Client Secret." href={AZURE_DOCS} />}
            secret
            required
          />
        </>
      )}
      {!preset && provider === 'eks' && (
        <>
          <TextField
            control={control}
            name="credentials.accessKeyID"
            label="Access Key ID"
            description={<CreateHint what="AWS Access Key ID with write access is required." href={AWS_DOCS} />}
            secret
            required
          />
          <TextField
            control={control}
            name="credentials.secretAccessKey"
            label="Secret Access Key"
            description={<CreateHint what="AWS Secret Access Key with write access is required." href={AWS_DOCS} />}
            secret
            required
          />
        </>
      )}
      {provider === 'eks' && <RegionField />}
      {!preset && provider === 'eks' && (
        <CheckField control={control} name="credentials.useAssumeRole" label="Enable Assume Role" />
      )}
      {!preset && provider === 'eks' && useAssumeRole && (
        <>
          <TextField
            control={control}
            name="credentials.assumeRoleARN"
            label="AssumeRole ARN"
            description={
              <>
                Specify to use an assumed role to run the user cluster.{' '}
                <DocsLink href="https://docs.aws.amazon.com/STS/latest/APIReference/API_AssumeRole.html">
                  More information about assumed roles
                </DocsLink>
              </>
            }
            secret
            required
          />
          <TextField
            control={control}
            name="credentials.assumeRoleExternalID"
            label="AssumeRole External ID"
            description={
              <>
                Specify to use an external ID in combination with the assumed role.{' '}
                <DocsLink href="https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_create_for-user_externalid.html">
                  More information about external IDs
                </DocsLink>
              </>
            }
            secret
            required
          />
        </>
      )}
      {!preset && provider === 'gke' && (
        <div className="flex flex-col gap-2">
          <TextField control={control} name="credentials.serviceAccount" label="Service Account" multiline required />
          <LoadFile name="credentials.serviceAccount" what="service account" />
        </div>
      )}
      {check.checking && <Spinner label="Validating..." />}
      {check.error && (
        <Alert
          tone="error"
          title={provider === 'gke' ? 'Service account is invalid.' : 'Provided credentials are invalid.'}
        >
          {check.error.message}
        </Alert>
      )}
    </>
  );
}

const AZURE_DOCS =
  'https://docs.microsoft.com/en-us/azure/active-directory/develop/howto-create-service-principal-portal';
const AWS_DOCS = 'https://docs.aws.amazon.com/general/latest/gr/managing-aws-access-keys.html';

function DocsLink({href, children}: {href: string; children: ReactNode}): ReactNode {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {children}
    </a>
  );
}

function CreateHint({what, href}: {what: string; href: string}): ReactNode {
  return (
    <>
      {what} <DocsLink href={href}>How to create one</DocsLink>
    </>
  );
}

function RegionField(): ReactNode {
  const {control} = useFormContext<{credentials: Credentials}>();
  const [preset, AccessKeyID, SecretAccessKey] = useWatch({
    control,
    name: ['credentials.preset', 'credentials.accessKeyID', 'credentials.secretAccessKey'],
  });
  const complete = !!preset || (!!AccessKeyID && !!SecretAccessKey);
  const headers = useSettled(
    complete ? JSON.stringify(preset ? {Credential: preset} : {AccessKeyID, SecretAccessKey}) : '',
  );
  const regions = useProviderLookup<string[]>(
    'eks-regions',
    listProjectEksRegions,
    headers ? (JSON.parse(headers) as Headers) : undefined,
  );
  const names = regions.data ?? [];
  return (
    <LookupField
      control={control}
      name="credentials.region"
      label="Region"
      description="Select region from the dropdown list"
      lookup={regions}
      options={toOptions(names)}
      fallback={names.includes(DEFAULT_REGION) ? DEFAULT_REGION : ''}
      required
    />
  );
}

/** A preset instead of credentials. */
export function PresetField({name, provider}: {name: string; provider: string}): ReactNode {
  const {control} = useFormContext<FieldValues>();
  const presets = usePresetNames(useProjectId(), provider);
  const none = presets.data?.length === 0;
  return (
    <SelectField
      control={control}
      id="km-wizard-select-preset"
      name={name}
      label="Provider Preset"
      description="With a preset, the credentials do not have to be entered."
      placeholder={none ? 'No Provider Presets available' : 'Select'}
      options={toOptions(presets.data ?? [])}
      disabled={none}
      clearable
    />
  );
}
