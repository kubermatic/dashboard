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
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {useForm, useWatch} from 'react-hook-form';
import {
  deleteExternalClusterMachineDeployment,
  getExternalClusterMachineDeploymentUpgrades,
  patchExternalClusterMachineDeployments,
  type ExternalCluster,
  type ExternalClusterMachineDeployment,
  type MasterVersion,
} from '@/api/generated';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {NumberField, SelectField, toOptions} from '@/components/form-fields';
import {getExternalProvider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {compareVersions} from '@/lib/versions';
import {externalClusterKey} from './data';

interface MachineDialogProps {
  projectId: string;
  cluster: ExternalCluster;
  deployment: ExternalClusterMachineDeployment;
  onClose: () => void;
}

/** What to send for a change. The providers change either the number of nodes or their version. */
export function deploymentPatch(
  deployment: ExternalClusterMachineDeployment,
  {replicas, version}: {replicas: number | null; version: string},
): Record<string, unknown> {
  if (replicas !== null && replicas !== (deployment.spec?.replicas ?? 0)) {
    return {spec: {replicas}};
  }
  // EKS chooses the patch version itself.
  const kubelet = deployment.cloud?.eks ? version.split('.').slice(0, 2).join('.') : version;
  return {spec: {template: {versions: {kubelet}}}};
}

export function UpdateDeploymentDialog({projectId, cluster, deployment, onClose}: MachineDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const path = {project_id: projectId, cluster_id: cluster.id!, machinedeployment_id: deployment.id!};
  const current = {
    replicas: deployment.spec?.replicas ?? 0,
    version: deployment.spec?.template.versions?.kubelet ?? '',
  };
  // The API can only change the version of machines that KubeOne manages.
  const hasReplicas = getExternalProvider(cluster) !== 'kubeOne';

  const upgrades = useQuery({
    queryKey: [...externalClusterKey(projectId, cluster.id), 'machine-deployment', deployment.id, 'upgrades'],
    queryFn: async ({signal}) =>
      ((await getExternalClusterMachineDeploymentUpgrades({path, signal, throwOnError: true})).data as
        MasterVersion[] | null) ?? [],
    meta: {silent: true},
  });
  const versions = [...new Set((upgrades.data ?? []).map(({version = ''}) => version))].toSorted((a, b) =>
    compareVersions(b, a),
  );

  const {control, handleSubmit} = useForm<{replicas: number | null; version: string}>({defaultValues: current});
  const [replicas, version] = useWatch({control, name: ['replicas', 'version']});
  const newReplicas = replicas !== current.replicas;
  const newVersion = version !== current.version;

  const update = useMutation({
    mutationFn: (values: typeof current) =>
      patchExternalClusterMachineDeployments({path, body: deploymentPatch(deployment, values), throwOnError: true}),
    onSuccess: () => {
      notify.success(`Updated the ${deployment.name} machine deployment`);
      void queryClient.invalidateQueries({queryKey: externalClusterKey(projectId, cluster.id)});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Update Machine Deployment"
      description={
        <>
          Update <b>{deployment.name}</b> machine deployment
        </>
      }
      submitLabel="Save Changes"
      busy={update.isPending}
      unchanged={(!newReplicas && !newVersion) || replicas === null}
      onSubmit={handleSubmit(values => update.mutate({...values, replicas: values.replicas ?? 0}))}
      onClose={onClose}
    >
      {hasReplicas && (
        <NumberField
          control={control}
          name="replicas"
          label="Replicas"
          description={newVersion ? 'To update Replicas you must save or cancel your current changes.' : undefined}
          min={1}
          integer
          disabled={newVersion}
          required
        />
      )}
      {upgrades.isPending && <Spinner label="Loading versions" />}
      {upgrades.error && <Alert tone="error">Versions could not be loaded: {upgrades.error.message}</Alert>}
      {upgrades.data && (
        <SelectField
          control={control}
          name="version"
          label="Kubelet Version"
          description={
            newReplicas
              ? 'To update Kubelet Version you must save or cancel your current changes.'
              : versions.length === 0
                ? 'No Kubelet Versions Available'
                : undefined
          }
          options={toOptions([...new Set([...versions, current.version])].filter(Boolean))}
          disabled={newReplicas || versions.length === 0}
        />
      )}
    </FormDialog>
  );
}

interface DeleteDeploymentDialogProps extends MachineDialogProps {
  onDeleted?: () => void;
}

export function DeleteDeploymentDialog(props: DeleteDeploymentDialogProps): ReactNode {
  const {projectId, cluster, deployment, onDeleted, onClose} = props;
  return (
    <DeleteDialog
      title={getExternalProvider(cluster) === 'eks' ? 'Delete Node Group' : 'Delete Node Pool'}
      description={
        <>
          Delete <b>{deployment.name}</b> of <b>{cluster.name}</b> cluster permanently?
        </>
      }
      onDelete={() =>
        deleteExternalClusterMachineDeployment({
          path: {project_id: projectId, cluster_id: cluster.id!, machinedeployment_id: deployment.id!},
          throwOnError: true,
        })
      }
      success={`Deleting the ${deployment.name} machine deployment`}
      invalidate={[externalClusterKey(projectId, cluster.id)]}
      onDeleted={onDeleted}
      onClose={onClose}
    />
  );
}
