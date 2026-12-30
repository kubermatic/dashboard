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

import {Alert, Button, CodeBlock, DescriptionItem, DescriptionList} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {FormProvider, useForm, useFormContext, useWatch} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {createExternalCluster, type ExternalCluster} from '@/api/generated';
import {TextField, YamlFormField} from '@/components/form-fields';
import {useProjectId} from '@/data/projects';
import {providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {PresetField} from '../external/credentials';
import {externalClustersKey} from '../external/data';
import {LoadFile} from '../external/load-file';
import {schemaOf} from '../external/requests';
import {WizardPage} from '../external/wizard-page';
import {
  CLUSTER_RULES,
  KUBEONE_PROVIDERS,
  kubeOneBody,
  kubeOneCredentialRules,
  kubeOneRules,
  NEW_KUBEONE,
  providerForm,
  type KubeOneProviderName,
  type KubeOneValues,
} from './requests';

const STEPS = [
  {value: 'provider', label: 'Provider'},
  {value: 'cluster', label: 'Cluster'},
  {value: 'credentials', label: 'Credentials'},
  {value: 'summary', label: 'Summary'},
];

const schema = schemaOf(kubeOneRules);

/** Imports a cluster that was created with KubeOne. */
export function KubeOneWizardPage(): ReactNode {
  const projectId = useProjectId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const form = useForm<KubeOneValues>({resolver: zodResolver(schema), defaultValues: NEW_KUBEONE, mode: 'onTouched'});
  const {control, trigger, getValues, setValue, handleSubmit} = form;
  const provider = useWatch({control, name: 'provider'});

  const create = useMutation({
    mutationFn: async (values: KubeOneValues) =>
      (
        await createExternalCluster({
          path: {project_id: projectId},
          body: kubeOneBody(values),
          headers: values.preset ? {Credential: values.preset} : undefined,
          throwOnError: true,
        })
      ).data as ExternalCluster,
    onSuccess: cluster => {
      notify.success(`Imported the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: externalClustersKey(projectId)});
      void navigate(`/projects/${projectId}/clusters/kubeoneclusters/${cluster.id}`);
    },
  });

  const current = STEPS[step]!.value;
  const next = async (): Promise<void> => {
    if (current === 'summary') {
      await handleSubmit(values => create.mutate(values))();
      return;
    }
    const rules = {cluster: CLUSTER_RULES, credentials: kubeOneCredentialRules(getValues())}[current] ?? {};
    if (await trigger(Object.keys(rules) as (keyof KubeOneValues)[])) {
      setStep(step + 1);
    }
  };
  const choose = (name: KubeOneProviderName): void => {
    if (name !== provider) {
      setValue('provider', name);
      setValue('preset', '');
      setValue('credentials', {});
    }
    setStep(1);
  };

  return (
    <FormProvider {...form}>
      <WizardPage
        title="Import KubeOne Cluster"
        back={{label: 'KubeOne Clusters', to: `/projects/${projectId}/kubeoneclusters`}}
        steps={STEPS}
        step={step}
        id="km-kubeone-wizard"
        submitLabel="Import KubeOne Cluster"
        busy={create.isPending}
        blocked={!provider}
        onBack={() => setStep(step - 1)}
        onNext={() => void next()}
      >
        {current === 'provider' && (
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(KUBEONE_PROVIDERS) as KubeOneProviderName[]).map(name => (
              <Button
                key={name}
                type="button"
                variant={name === provider ? 'default' : 'outline'}
                aria-pressed={name === provider}
                onClick={() => choose(name)}
              >
                {providerName(name)}
              </Button>
            ))}
          </div>
        )}
        {current === 'cluster' && <ClusterStep />}
        {current === 'credentials' && provider && <CredentialsStep provider={provider} />}
        {current === 'summary' && provider && <Summary values={getValues()} provider={provider} />}
      </WizardPage>
    </FormProvider>
  );
}

function ClusterStep(): ReactNode {
  const {control} = useFormContext<KubeOneValues>();
  return (
    <>
      <YamlFormField
        control={control}
        name="manifest"
        label="Manifest"
        description={
          <>
            Created by using <code>kubeone config dump -m kubeone.yaml -t tf.json</code>
          </>
        }
        required
      />
      <LoadFile name="manifest" what="manifest" />
      <TextField
        control={control}
        name="privateKey"
        label="Private SSH Key"
        description="Enter the Private SSH Key which was used while creating the KubeOne cluster."
        multiline
        required
      />
      <LoadFile name="privateKey" what="SSH key" />
      <TextField
        control={control}
        name="passphrase"
        label="Passphrase"
        description="Leave this field blank if SSH Key has no passphrase."
        secret
      />
    </>
  );
}

function CredentialsStep({provider}: {provider: KubeOneProviderName}): ReactNode {
  const {control} = useFormContext<KubeOneValues>();
  const preset = useWatch({control, name: 'preset'});
  const {fields, noPreset} = providerForm(provider);
  return (
    <>
      {noPreset ? (
        <Alert tone="info">Preset support for this provider is not added yet.</Alert>
      ) : (
        <PresetField name="preset" provider={provider} />
      )}
      {!preset &&
        fields.map(({name, label, secret, multiline}) => (
          <TextField
            key={name}
            control={control}
            name={`credentials.${name}`}
            label={label}
            description={`Enter ${label} used to create the KubeOne cluster.`}
            secret={secret}
            multiline={multiline}
            required
          />
        ))}
    </>
  );
}

function Summary({values, provider}: {values: KubeOneValues; provider: KubeOneProviderName}): ReactNode {
  const {preset, credentials, manifest, passphrase} = values;
  return (
    <>
      <DescriptionList>
        <DescriptionItem term="Provider">{providerName(provider)}</DescriptionItem>
        {preset ? (
          <DescriptionItem term="Preset">{preset}</DescriptionItem>
        ) : (
          providerForm(provider).fields.map(({name, label, secret}) => (
            <DescriptionItem key={name} term={label}>
              {secret ? HIDDEN : credentials[name]}
            </DescriptionItem>
          ))
        )}
        <DescriptionItem term="Private SSH Key">{HIDDEN}</DescriptionItem>
        {passphrase && <DescriptionItem term="Passphrase">{HIDDEN}</DescriptionItem>}
      </DescriptionList>
      <h3 className="font-medium">Manifest</h3>
      <CodeBlock maxHeight="24rem" copyLabel="Copy manifest">
        {manifest}
      </CodeBlock>
    </>
  );
}

const HIDDEN = '••••••';
