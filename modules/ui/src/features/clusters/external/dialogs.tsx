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
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {FormProvider, useForm} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {z} from 'zod';
import {
  deleteExternalCluster,
  patchExternalCluster,
  updateExternalCluster,
  type ExternalCluster,
} from '@/api/generated';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {SelectField, TextField, toOptions, YamlFormField} from '@/components/form-fields';
import {requiredYaml} from '@/components/yaml-field';
import {encodeBase64} from '@/lib/base64';
import {getExternalProvider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';
import {externalClusterKey, externalClustersKey, listPage, useExternalMachineDeployments} from './data';
import {LoadFile} from './load-file';

interface ClusterDialogProps {
  projectId: string;
  cluster: ExternalCluster;
  onClose: () => void;
}

export function DisconnectDialog({projectId, cluster, onClose}: ClusterDialogProps): ReactNode {
  const navigate = useNavigate();
  return (
    <DeleteDialog
      title="Disconnect Cluster"
      description={
        <>
          Are you sure you want to disconnect <b>{cluster.name}</b> cluster? This action will not remove the cluster
          from the cloud provider&apos;s end.
        </>
      }
      confirmLabel="Disconnect"
      onDelete={() =>
        deleteExternalCluster({
          path: {project_id: projectId, cluster_id: cluster.id!},
          headers: {action: 'disconnect'},
          throwOnError: true,
        })
      }
      success={`Disconnected the ${cluster.name} cluster`}
      invalidate={[externalClustersKey(projectId)]}
      onDeleted={() => void navigate(`/projects/${projectId}/${listPage(cluster)}`)}
      onClose={onClose}
    />
  );
}

/** Deletes the cluster at the provider. */
export function DeleteClusterDialog({projectId, cluster, onClose}: ClusterDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const deployments = useExternalMachineDeployments(projectId, cluster.id!);
  const groups = deployments.data ?? [];
  const names = groups.map(({name}) => name).join(', ');
  // AWS refuses to delete a cluster that has node groups.
  const blocked = getExternalProvider(cluster) === 'eks' && groups.length > 0;

  const {control, handleSubmit} = useForm({
    resolver: zodResolver(z.object({name: z.literal(cluster.name, 'Enter the name of the cluster.')})),
    defaultValues: {name: ''},
  });
  const remove = useMutation({
    mutationFn: () =>
      deleteExternalCluster({
        path: {project_id: projectId, cluster_id: cluster.id!},
        headers: {action: 'delete'},
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Deleting the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: externalClustersKey(projectId)});
      onClose();
      void navigate(`/projects/${projectId}/${listPage(cluster)}`);
    },
  });

  return (
    <FormDialog
      title="Delete External Cluster"
      description={
        <>
          Delete <b>{cluster.name}</b> cluster permanently? This action will remove the cluster from the cloud
          provider&apos;s end.
        </>
      }
      submitLabel="Delete Cluster"
      submitId="km-delete-external-cluster-dialog-delete-btn"
      destructive
      busy={remove.isPending}
      unchanged={deployments.isPending || blocked}
      onSubmit={handleSubmit(() => remove.mutate())}
      onClose={onClose}
    >
      {deployments.isPending && <Spinner label="Loading node groups" />}
      {groups.length > 0 && (
        <Alert tone="warning">
          Cluster has nodegroups attached ({names}).
          {blocked && ' Please delete nodegroups before deleting the cluster.'}
        </Alert>
      )}
      <TextField
        control={control}
        name="name"
        id="km-delete-external-cluster-dialog-input"
        label="Cluster Name"
        description={`Enter ${cluster.name} to confirm.`}
        disabled={blocked}
        required
      />
    </FormDialog>
  );
}

const connectionSchema = z.object({name: required, kubeconfig: requiredYaml});

/** Replaces the kubeconfig of a cluster that was connected with one. */
export function EditConnectionDialog({projectId, cluster, onClose}: ClusterDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const form = useForm({
    resolver: zodResolver(connectionSchema),
    defaultValues: {name: cluster.name ?? '', kubeconfig: ''},
    mode: 'onTouched',
  });
  const update = useMutation({
    mutationFn: ({name, kubeconfig}: z.infer<typeof connectionSchema>) =>
      updateExternalCluster({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {name, kubeconfig: encodeBase64(kubeconfig)},
        throwOnError: true,
      }),
    onSuccess: (_, {name}) => {
      notify.success(`Updated the ${name} cluster`);
      void queryClient.invalidateQueries({queryKey: externalClustersKey(projectId)});
      void queryClient.invalidateQueries({queryKey: externalClusterKey(projectId, cluster.id)});
      onClose();
    },
  });
  return (
    <FormProvider {...form}>
      <FormDialog
        title="Edit Cluster Connection"
        description={
          <>
            Edit connection of <b>{cluster.name}</b> cluster
          </>
        }
        submitLabel="Save Changes"
        submitId="external-cluster-confirm-btn"
        busy={update.isPending}
        onSubmit={form.handleSubmit(values => update.mutate(values))}
        onClose={onClose}
      >
        <TextField control={form.control} name="name" label="Name" id="external-cluster-name-input" required />
        <YamlFormField control={form.control} name="kubeconfig" label="Kubeconfig" required />
        <LoadFile name="kubeconfig" what="kubeconfig" />
      </FormDialog>
    </FormProvider>
  );
}

interface VersionDialogProps extends ClusterDialogProps {
  /** The best choice first. */
  versions: string[];
  /** Some versions are missing because the nodes are too old. */
  restricted: boolean;
}

export function ControlPlaneVersionDialog(props: VersionDialogProps): ReactNode {
  const {projectId, cluster, versions, restricted, onClose} = props;
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({defaultValues: {version: versions[0] ?? ''}});
  const change = useMutation({
    mutationFn: ({version}: {version: string}) =>
      patchExternalCluster({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {spec: {version}},
        throwOnError: true,
      }),
    onSuccess: (_, {version}) => {
      notify.success(`Updating the ${cluster.name} cluster to the ${version} version`);
      void queryClient.invalidateQueries({queryKey: externalClusterKey(projectId, cluster.id)});
      onClose();
    },
  });
  return (
    <FormDialog
      title="Change Control Plane Version"
      description={
        <>
          Change Control Plane Version of <b>{cluster.name}</b> cluster
        </>
      }
      submitLabel="Change Version"
      busy={change.isPending}
      onSubmit={handleSubmit(values => change.mutate(values))}
      onClose={onClose}
    >
      {restricted && <Alert tone="info">{RESTRICTED}</Alert>}
      <SelectField
        control={control}
        name="version"
        label="Control Plane Version"
        options={toOptions(versions)}
        required
      />
    </FormDialog>
  );
}

export const RESTRICTED =
  'Some Kubernetes versions are not available due to incompatible nodes running in the cluster. Upgrade or recreate ' +
  'your nodes before you can upgrade your cluster to the latest version.';
