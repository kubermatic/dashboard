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

import {useMutation, useQueryClient} from '@tanstack/react-query';
import {type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {patchClusterV2, upgradeClusterNodeDeploymentsV2, type Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, SelectField, toOptions} from '@/components/form-fields';
import {clusterKey} from '@/data/clusters';
import {notify} from '@/lib/notify';

interface VersionDialogProps {
  projectId: string;
  cluster: Cluster;
  /** The best choice first. */
  versions: string[];
  onClose: () => void;
}

export function ClusterVersionDialog({projectId, cluster, versions, onClose}: VersionDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const path = {project_id: projectId, cluster_id: cluster.id!};
  const {control, handleSubmit} = useForm({defaultValues: {version: versions[0] ?? '', machines: false}});

  const upgradeMachines = useMutation({
    mutationFn: (version: string) => upgradeClusterNodeDeploymentsV2({path, body: {version}, throwOnError: true}),
    onSuccess: (_, version) =>
      notify.success(`Updating the machine deployments version to the ${version} for the ${cluster.name} cluster`),
  });
  const change = useMutation({
    mutationFn: ({version}: {version: string; machines: boolean}) =>
      patchClusterV2({path, body: {spec: {version}}, throwOnError: true}),
    onSuccess: (_, {version, machines}) => {
      notify.success(`Updating the ${cluster.name} cluster to the ${version} version`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      if (machines) {
        upgradeMachines.mutate(version);
      }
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
      <SelectField
        control={control}
        name="version"
        label="Control Plane Version"
        options={toOptions(versions)}
        required
      />
      <CheckField control={control} name="machines" label="Upgrade Machine Deployments" />
    </FormDialog>
  );
}

export function CniVersionDialog({projectId, cluster, versions, onClose}: VersionDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({defaultValues: {version: versions[0] ?? ''}});
  const change = useMutation({
    mutationFn: ({version}: {version: string}) =>
      patchClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {spec: {cniPlugin: {version}}},
        throwOnError: true,
      }),
    onSuccess: (_, {version}) => {
      notify.success(`Updating the CNI version to the ${version} for the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Change CNI Plugin Version"
      description={
        <>
          Change CNI Plugin Version of <b>{cluster.name}</b> cluster
        </>
      }
      submitLabel="Change CNI Version"
      busy={change.isPending}
      onSubmit={handleSubmit(values => change.mutate(values))}
      onClose={onClose}
    >
      <SelectField control={control} name="version" label="CNI Plugin Version" options={toOptions(versions)} required />
    </FormDialog>
  );
}
