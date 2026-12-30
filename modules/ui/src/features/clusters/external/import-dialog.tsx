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

import {Button} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {FormProvider, useForm, useWatch} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {
  createExternalCluster,
  listAksClusters,
  listEksClusters,
  listGkeClusters,
  type ExternalCluster,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {TextField, YamlFormField} from '@/components/form-fields';
import {requiredYaml} from '@/components/yaml-field';
import {encodeBase64} from '@/lib/base64';
import {providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';
import {LookupField} from '../providers/lookup-field';
import {CredentialsFields, useCredentials, useProviderLookup} from './credentials';
import {clusterPage, externalClustersKey} from './data';
import {LoadFile} from './load-file';
import {
  CLOUDS,
  credentialRules,
  importBody,
  NO_CREDENTIALS,
  schemaOf,
  type CloudName,
  type ClusterChoice,
  type Credentials,
  type Rules,
} from './requests';

interface Values {
  provider: CloudName | 'custom' | '';
  credentials: Credentials;
  /** The key of a cluster at the provider. */
  cluster: string;
  name: string;
  kubeconfig: string;
}

const NEW: Values = {provider: '', credentials: NO_CREDENTIALS, cluster: '', name: '', kubeconfig: ''};

const schema = schemaOf<Values>(({provider, credentials}): Rules => {
  switch (provider) {
    case '':
      return {provider: required};
    case 'custom':
      return {name: required, kubeconfig: requiredYaml};
    default:
      return {...credentialRules(provider, credentials), cluster: required};
  }
});

const LIST = {aks: listAksClusters, eks: listEksClusters, gke: listGkeClusters};

/** The name alone is not unique at the provider. */
const keyOf = ({name, location, resourceGroup, region, zone}: ClusterChoice): string =>
  [name, location ?? region ?? zone, resourceGroup].filter(Boolean).join(' / ');

/** Adds a cluster that exists already: from a cloud provider, or any other one with its kubeconfig. */
export function ImportDialog({projectId, onClose}: {projectId: string; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const form = useForm<Values>({resolver: zodResolver(schema), defaultValues: NEW, mode: 'onTouched'});
  const [provider, credentials] = useWatch({control: form.control, name: ['provider', 'credentials']});
  const cloud = provider === 'custom' || provider === '' ? undefined : provider;

  const check = useCredentials(cloud ?? 'aks', cloud ? credentials : NO_CREDENTIALS);
  const clusters = useProviderLookup<ClusterChoice[] | null>(
    `${cloud}-clusters`,
    LIST[cloud ?? 'aks'],
    cloud && check.headers,
  );
  const imported = (clusters.data ?? []).filter(cluster => cluster.imported);
  const available = (clusters.data ?? []).filter(cluster => !cluster.imported);

  const add = useMutation({
    mutationFn: async (values: Values) =>
      (
        await createExternalCluster({
          path: {project_id: projectId},
          ...(cloud
            ? {
                body: importBody(
                  cloud,
                  values.credentials,
                  available.find(entry => keyOf(entry) === values.cluster)!,
                ),
                headers: values.credentials.preset ? {Credential: values.credentials.preset} : undefined,
              }
            : {body: {name: values.name, kubeconfig: encodeBase64(values.kubeconfig)}}),
          throwOnError: true,
        })
      ).data as ExternalCluster,
    onSuccess: cluster => {
      notify.success(`Added the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: externalClustersKey(projectId)});
      onClose();
      void navigate(clusterPage(projectId, cluster));
    },
  });

  const providerButton = (value: Exclude<Values['provider'], ''>, label: string, id?: string): ReactNode => (
    <Button
      key={value}
      id={id}
      type="button"
      variant={value === provider ? 'default' : 'outline'}
      aria-pressed={value === provider}
      onClick={() => value !== provider && form.reset({...NEW, provider: value})}
    >
      {label}
    </Button>
  );

  return (
    <FormProvider {...form}>
      <FormDialog
        title="Add External Cluster"
        submitLabel={cloud ? 'Import Cluster' : 'Add External Cluster'}
        submitId="external-cluster-add-btn"
        busy={add.isPending}
        unchanged={!provider || (!!cloud && check.waiting)}
        onSubmit={form.handleSubmit(values => add.mutate(values))}
        onClose={onClose}
      >
        <div role="group" aria-label="Import from" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Import</h3>
          <div className="grid grid-cols-3 gap-2">{CLOUDS.map(name => providerButton(name, providerName(name)))}</div>
        </div>
        <div role="group" aria-label="Connect" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Connect</h3>
          {providerButton('custom', 'Any provider', 'external-cluster-any-provider-btn')}
          <p className="text-xs text-muted-foreground">
            Connected clusters are read-only and cannot be modified. KKP needs their kubeconfig.
          </p>
        </div>
        {provider === 'custom' && (
          <>
            <TextField control={form.control} name="name" label="Name" id="external-cluster-name-input" required />
            <YamlFormField control={form.control} name="kubeconfig" label="Kubeconfig" required />
            <LoadFile name="kubeconfig" what="kubeconfig" />
          </>
        )}
        {cloud && (
          <>
            <CredentialsFields provider={cloud} check={check} />
            <LookupField
              control={form.control}
              name="cluster"
              label="Cluster"
              description={
                imported.length
                  ? `Imported already: ${imported.map(keyOf).join(', ')}`
                  : 'The clusters are listed when the credentials are complete.'
              }
              lookup={clusters}
              options={available.map(cluster => ({value: keyOf(cluster), label: keyOf(cluster)}))}
              disabled={!check.headers}
              fallback=""
              required
            />
          </>
        )}
      </FormDialog>
    </FormProvider>
  );
}
