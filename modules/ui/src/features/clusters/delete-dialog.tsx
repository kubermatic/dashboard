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

import {Alert} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useEffect, type ReactNode} from 'react';
import {useForm, useWatch} from 'react-hook-form';
import {deleteClusterV2, type Cluster} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, TextField} from '@/components/form-fields';
import {clusterKey} from '@/data/clusters';
import {useAdminSettings} from '@/data/settings';
import {notify} from '@/lib/notify';

interface Values {
  name: string;
  loadBalancers: boolean;
  volumes: boolean;
  retained: boolean;
}

interface DeleteClusterDialogProps {
  projectId: string;
  cluster: Cluster;
  onDeleted?: () => void;
  onClose: () => void;
}

export function DeleteClusterDialog({projectId, cluster, onDeleted, onClose}: DeleteClusterDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const {enabled = false, enforced} = useAdminSettings().cleanupOptions ?? {};
  const {control, handleSubmit, setValue} = useForm<Values>({
    defaultValues: {name: '', loadBalancers: enabled, volumes: enabled, retained: false},
  });
  const {name, loadBalancers, volumes, retained} = useWatch({control}) as Values;

  // Data that was meant to be kept needs a new decision every time.
  useEffect(() => {
    if (!volumes) {
      setValue('retained', false);
    }
  }, [volumes, setValue]);

  const remove = useMutation({
    mutationFn: ({loadBalancers, volumes, retained}: Values) =>
      deleteClusterV2({
        path: {project_id: projectId, cluster_id: cluster.id!},
        headers: {
          DeleteLoadBalancers: loadBalancers,
          DeleteVolumes: volumes,
          DeleteRetainedVolumes: retained,
        },
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success(`Deleting the ${cluster.name} cluster`);
      void queryClient.invalidateQueries({queryKey: ['clusters', projectId]});
      void queryClient.invalidateQueries({queryKey: clusterKey(projectId, cluster.id)});
      onClose();
      onDeleted?.();
    },
  });

  return (
    <FormDialog
      title="Delete Cluster"
      description={
        <>
          Delete <b>{cluster.name}</b> cluster permanently?
        </>
      }
      submitLabel="Delete Cluster"
      submitId="km-delete-cluster-dialog-delete-btn"
      destructive
      busy={remove.isPending}
      unchanged={name !== cluster.name}
      onSubmit={handleSubmit(values => remove.mutate(values))}
      onClose={onClose}
    >
      <TextField
        control={control}
        name="name"
        id="km-delete-cluster-dialog-input"
        label="Cluster Name"
        description="Enter the name of the cluster to confirm."
        required
      />
      {enforced && <p className="text-sm text-muted-foreground">The cleanup is enforced by the admin.</p>}
      <CheckField
        control={control}
        name="loadBalancers"
        id="km-delete-cluster-lb-cleanup"
        label="Cleanup connected Load Balancers"
        disabled={enforced}
      />
      <CheckField
        control={control}
        name="volumes"
        id="km-delete-cluster-volume-cleanup"
        label="Cleanup connected volumes (dynamically provisioned PVs and PVCs)"
        disabled={enforced}
      />
      <CheckField
        control={control}
        name="retained"
        id="km-delete-cluster-retained-volume-cleanup"
        label="Also delete volumes with reclaim policy Retain"
        disabled={!volumes}
      />
      {retained && (
        <Alert tone="warning" id="km-delete-cluster-retained-volume-warning">
          Data on volumes with reclaim policy Retain will be lost permanently, even if another cluster uses the same
          disk.
        </Alert>
      )}
      {!enforced && !(loadBalancers && volumes) && (
        <Alert tone="warning">Deactivating clean up may result in leftover resources at your provider</Alert>
      )}
    </FormDialog>
  );
}
