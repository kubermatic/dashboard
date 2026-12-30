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

import {Button, DescriptionItem, DescriptionList} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {FormProvider, useForm, useWatch} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {createExternalCluster, type Body} from '@/api/generated';
import {useProjectId} from '@/data/projects';
import {providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {CredentialsFields, useCredentials} from './credentials';
import {externalClustersKey} from './data';
import {AksDetails, EksDetails, GkeDetails} from './details-fields';
import {
  CLOUDS,
  clusterBody,
  credentialHeaders,
  credentialRules,
  DEFAULT_POOL,
  detailRules,
  NEW_CLUSTER,
  schemaOf,
  type CloudName,
  type ClusterValues,
} from './requests';
import {WizardPage} from './wizard-page';

const STEPS = [
  {value: 'provider', label: 'Provider'},
  {value: 'settings', label: 'Settings'},
  {value: 'external-cluster-details', label: 'External Cluster Details'},
  {value: 'summary', label: 'Summary'},
];

const rulesFor = {
  settings: (provider: CloudName, {credentials}: ClusterValues) => credentialRules(provider, credentials),
  'external-cluster-details': detailRules,
};

const schema = schemaOf<ClusterValues>(values =>
  values.provider
    ? {...credentialRules(values.provider, values.credentials), ...detailRules(values.provider, values)}
    : {},
);

/** Creates a cluster at AKS, EKS or GKE. */
export function ExternalClusterWizardPage(): ReactNode {
  const projectId = useProjectId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const form = useForm<ClusterValues>({resolver: zodResolver(schema), defaultValues: NEW_CLUSTER, mode: 'onTouched'});
  const {control, trigger, getValues, reset, handleSubmit} = form;
  const [provider, credentials] = useWatch({control, name: ['provider', 'credentials']});
  const check = useCredentials(provider || 'aks', credentials);
  const list = `/projects/${projectId}/externalclusters`;

  const create = useMutation({
    mutationFn: (values: ClusterValues) =>
      createExternalCluster({
        path: {project_id: projectId},
        body: clusterBody(values.provider as CloudName, values),
        // The classic UI sends the credentials as headers too. The generated type only knows the preset.
        headers: credentialHeaders(values.provider as CloudName, values.credentials),
        throwOnError: true,
      }),
    onSuccess: (_, {name}) => {
      notify.success(`Created the ${name} external cluster`);
      void queryClient.invalidateQueries({queryKey: externalClustersKey(projectId)});
      void navigate(list);
    },
  });

  const current = STEPS[step]!.value;
  const next = async (): Promise<void> => {
    if (!provider) {
      return;
    }
    if (current === 'summary') {
      await handleSubmit(values => create.mutate(values))();
      return;
    }
    const rules = current === 'provider' ? {} : rulesFor[current as keyof typeof rulesFor](provider, getValues());
    if (await trigger(Object.keys(rules) as (keyof ClusterValues)[])) {
      setStep(step + 1);
    }
  };
  const choose = (name: CloudName): void => {
    if (name !== provider) {
      reset({...NEW_CLUSTER, provider: name});
    }
    setStep(1);
  };

  const Details = {aks: AksDetails, eks: EksDetails, gke: GkeDetails}[provider || 'aks'];
  return (
    <FormProvider {...form}>
      <WizardPage
        title="Create External Cluster"
        back={{label: 'External Clusters', to: list}}
        steps={STEPS}
        step={step}
        id="km-external-cluster-wizard"
        submitLabel="Create External Cluster"
        busy={create.isPending}
        blocked={!provider || (current === 'settings' && check.waiting)}
        onBack={() => setStep(step - 1)}
        onNext={() => void next()}
      >
        {current === 'provider' && (
          <div className="grid gap-2 sm:grid-cols-3">
            {CLOUDS.map(name => (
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
        {current === 'settings' && provider && <CredentialsFields provider={provider} check={check} />}
        {current === 'external-cluster-details' && check.headers && <Details headers={check.headers} />}
        {current === 'summary' && provider && (
          <Summary provider={provider} preset={credentials.preset} body={clusterBody(provider, getValues())} />
        )}
      </WizardPage>
    </FormProvider>
  );
}

function Summary({provider, preset, body}: {provider: CloudName; preset: string; body: Body}): ReactNode {
  const {cloud, spec} = body;
  const pool = spec?.aksclusterSpec?.machineDeploymentSpec;
  const settings = pool?.basicSettings;
  const vpc = spec?.eksclusterSpec?.vpcConfigRequest;
  const gke = spec?.gkeclusterSpec;
  const rows: Record<CloudName, [term: string, value: ReactNode][]> = {
    aks: [
      ['Version', spec?.version],
      ['Location', cloud?.aks?.location],
      ['Resource Group', cloud?.aks?.resourceGroup],
      ['Node Pool Name', pool?.name],
      ['VM Size', settings?.vmSize],
      ['Count', settings?.count],
      ['Mode', settings?.mode],
      ['AutoScaling', settings?.enableAutoScaling ? 'Enabled' : 'Disabled'],
      ['Max Count', settings?.scalingConfig?.maxCount],
      ['Min Count', settings?.scalingConfig?.minCount],
    ],
    eks: [
      ['Version', spec?.version],
      ['Region', cloud?.eks?.region],
      ['Cluster Service Role', spec?.eksclusterSpec?.roleArn],
      ['VPC', vpc?.vpcId],
      ['Subnets', vpc?.subnetIds?.join(', ')],
      ['Security Groups', vpc?.securityGroupIds?.join(', ')],
    ],
    gke: [
      ['Zone', cloud?.gke?.zone],
      ['Release Channel', gke?.releaseChannel ?? 'STATIC'],
      ['Version', gke?.initialClusterVersion],
      ['Node Pool Name', DEFAULT_POOL],
      ['Machine Type', gke?.nodeConfig?.machineType],
      ['Disk Type', gke?.nodeConfig?.diskType],
      ['Disk Size', `${gke?.nodeConfig?.diskSizeGb} GB`],
      ['Initial Node Count', gke?.initialNodeCount],
    ],
  };
  return (
    <DescriptionList>
      <DescriptionItem term="Name">{body.name}</DescriptionItem>
      <DescriptionItem term="Provider">{providerName(provider)}</DescriptionItem>
      <DescriptionItem term="Preset">{preset || 'No preset selected'}</DescriptionItem>
      {rows[provider]
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([term, value]) => (
          <DescriptionItem key={term} term={term} className="break-all">
            {value}
          </DescriptionItem>
        ))}
    </DescriptionList>
  );
}
