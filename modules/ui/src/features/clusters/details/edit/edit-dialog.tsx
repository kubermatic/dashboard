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

import {Spinner} from '@kubermatic/ui-kit';
import {edition} from '@edition';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {FormProvider, useForm} from 'react-hook-form';
import {z} from 'zod';
import {patchClusterV2, type Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, TextField} from '@/components/form-fields';
import {clusterKey} from '@/data/clusters';
import {useDatacenter} from '@/data/datacenters';
import {getProvider} from '@/lib/clusters';
import {toTexts} from '@/lib/labels';
import {notify} from '@/lib/notify';
import {useSpecRules} from '../../spec/data';
import {
  BackupFields,
  CsiField,
  DashboardField,
  KubeLbFields,
  KyvernoField,
  MlaFields,
  OpaField,
  SkipRouterField,
} from '../../spec/feature-fields';
import {AnnotationsField, LabelsField} from '../../spec/label-fields';
import {AllowedRangesFields, EgressProxyFields, KonnectivityField} from '../../spec/network-fields';
import type {SpecRules} from '../../spec/rules';
import {AdmissionPluginFields, AuditFields, EncryptionFields} from '../../spec/security-fields';
import {specSchema, versionOf, type SpecValues} from '../../spec/values';
import {Badges} from '../summary';
import {editPatch, inheritedLabels, toEditValues} from './patch';

const MIN_NAME_LENGTH = 3;

interface EditClusterDialogProps {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

/** Changes the settings of a cluster. The credentials of the provider have a dialog of their own. */
export function EditClusterDialog(props: EditClusterDialogProps): ReactNode {
  const {cluster, onClose} = props;
  // The page loads the cluster again and again. The form belongs to the state at its start.
  const [initial] = useState(cluster);
  const loaded = useSpecRules(useDatacenter(cluster.spec?.cloud?.dc), getProvider(cluster));
  // They are undefined again while something that could not be loaded is requested once more. The form must stay.
  const [rules, setRules] = useState(loaded);
  if (!rules && loaded) {
    setRules(loaded);
  }
  return rules ? (
    <EditForm {...props} cluster={initial} rules={rules} />
  ) : (
    <FormDialog
      title="Edit Cluster"
      submitLabel="Save Changes"
      busy={false}
      unchanged
      onSubmit={event => event.preventDefault()}
      onClose={onClose}
    >
      <Spinner label="Loading settings" />
    </FormDialog>
  );
}

function EditForm({
  projectId,
  cluster,
  rules: allRules,
  onClose,
}: EditClusterDialogProps & {rules: SpecRules}): ReactNode {
  const provider = getProvider(cluster);
  const queryClient = useQueryClient();
  const [rules] = useState(() => ({
    ...allRules,
    // Static labels are suggestions for new clusters. Here they only matter for labels that the cluster has.
    staticLabels: allRules.staticLabels.filter(({key = ''}) => key in (cluster.labels ?? {})),
    restrictedLabels: [...allRules.restrictedLabels, ...Object.keys(cluster.inheritedLabels ?? {})],
  }));
  const wasEncrypted = !!cluster.spec?.encryptionConfiguration?.enabled;
  const inherited = inheritedLabels(cluster);

  const form = useForm({
    resolver: zodResolver(
      z.object({
        cluster: specSchema({
          minNameLength: MIN_NAME_LENGTH,
          restrictedLabels: rules.restrictedLabels,
          restrictedAnnotations: [...rules.hiddenAnnotations, ...rules.protectedAnnotations],
          hasEncryptionKey: wasEncrypted,
        }),
      }),
    ),
    defaultValues: {cluster: toEditValues(cluster, rules, provider)},
    mode: 'onTouched',
  });

  const save = useMutation({
    mutationFn: ({cluster: values}: {cluster: SpecValues}) =>
      patchClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!},
        query: {skip_kubelet_version_validation: true},
        body: editPatch(values, {cluster, rules, provider, isEnterprise: edition.isEnterprise}),
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Updated the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      void queryClient.invalidateQueries({queryKey: ['clusters', projectId]});
      onClose();
    },
  });

  return (
    <FormProvider {...form}>
      <FormDialog
        title="Edit Cluster"
        description={
          <>
            Edit <b>{cluster.name}</b> cluster
          </>
        }
        submitLabel="Save Changes"
        submitId="km-edit-cluster-dialog-edit-btn"
        busy={save.isPending}
        onSubmit={form.handleSubmit(values => save.mutate(values))}
        onClose={onClose}
      >
        <TextField control={form.control} name="cluster.name" id="km-edit-cluster-dialog-input" label="Name" required />

        <Group title="Network">
          <AllowedRangesFields rules={rules} />
          <KonnectivityField locked={!!cluster.spec?.clusterNetwork?.konnectivityEnabled} />
          {rules.router && <SkipRouterField />}
          <EgressProxyFields />
        </Group>

        <Group title="Security">
          <AdmissionPluginFields rules={rules} version={versionOf(cluster)} />
          <AuditFields rules={rules} />
          {wasEncrypted ? (
            // The API ignores a new key, so there is no field for it.
            <CheckField
              control={form.control}
              name="cluster.encryption"
              label="Encryption at Rest"
              description="Encrypts Kubernetes secrets at rest in etcd with a secretbox key."
            />
          ) : (
            <EncryptionFields />
          )}
          <OpaField rules={rules} />
          {rules.kyverno && <KyvernoField />}
        </Group>

        <Group title="Features">
          {rules.mla && <MlaFields rules={rules} />}
          {rules.dashboard && <DashboardField />}
          {edition.isEnterprise && (rules.kubelb.available || cluster.spec?.kubelb?.enabled) && (
            <KubeLbFields rules={rules} />
          )}
          <CsiField rules={rules} />
          {rules.backup && <BackupFields projectId={projectId} />}
        </Group>

        <Group title="Labels and Annotations">
          {Object.keys(inherited).length > 0 && (
            <div className="flex flex-col gap-2 text-sm">
              Labels of the project, which clusters cannot change:
              <Badges values={toTexts(inherited)} />
            </div>
          )}
          <LabelsField rules={rules} />
          <AnnotationsField rules={rules} />
        </Group>
      </FormDialog>
    </FormProvider>
  );
}

function Group({title, children}: {title: string; children: ReactNode}): ReactNode {
  return (
    <section className="flex min-w-0 flex-col gap-4 border-t pt-4">
      <h3 className="text-sm font-bold text-heading">{title}</h3>
      {children}
    </section>
  );
}
