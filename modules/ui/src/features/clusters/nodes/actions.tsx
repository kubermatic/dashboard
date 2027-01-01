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

import {ConfirmDialog} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {deleteMachineDeployment, restartMachineDeployment, type Cluster, type NodeDeployment} from '@/api/generated';
import {DeleteDialog} from '@/components/delete-dialog';
import {notify} from '@/lib/notify';
import {deploymentsKey} from './data';
import {DeploymentDialog} from './deployment-dialog';

type Action = 'add' | 'edit' | 'restart' | 'delete';

interface DeploymentActionsProps {
  projectId: string;
  cluster: Cluster;
  onDeleted?: () => void;
}

/** The dialogs for machine deployments, and a function that opens them. */
export function useDeploymentActions(
  props: DeploymentActionsProps,
): [dialog: ReactNode, open: (action: Action, deployment?: NodeDeployment) => void] {
  const [opened, setOpened] = useState<{action: Action; deployment?: NodeDeployment}>();
  const dialog = opened && <ActionDialog {...props} {...opened} onClose={() => setOpened(undefined)} />;
  return [dialog, (action, deployment) => setOpened({action, deployment})];
}

interface ActionDialogProps extends DeploymentActionsProps {
  action: Action;
  deployment?: NodeDeployment;
  onClose: () => void;
}

function ActionDialog({projectId, cluster, action, deployment, onDeleted, onClose}: ActionDialogProps): ReactNode {
  if (!deployment || action === 'edit') {
    return <DeploymentDialog {...{projectId, cluster, deployment, onClose}} />;
  }
  const {id = '', name = ''} = deployment;
  if (action === 'restart') {
    return <RestartDialog {...{projectId, cluster, deployment, onClose}} />;
  }
  return (
    <DeleteDialog
      title="Delete Machine Deployment"
      description={
        <>
          Delete <b>{name}</b> machine deployment of <b>{cluster.name}</b> cluster permanently?
        </>
      }
      onDelete={() =>
        deleteMachineDeployment({
          path: {project_id: projectId, cluster_id: cluster.id!, machinedeployment_id: id},
          throwOnError: true,
        })
      }
      success={`Deleting the ${name} machine deployment`}
      invalidate={[deploymentsKey(projectId, cluster.id!)]}
      onDeleted={onDeleted}
      onClose={onClose}
    />
  );
}

type RestartDialogProps = Required<Pick<ActionDialogProps, 'projectId' | 'cluster' | 'deployment' | 'onClose'>>;

function RestartDialog({projectId, cluster, deployment, onClose}: RestartDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const restart = useMutation({
    mutationFn: () =>
      restartMachineDeployment({
        path: {project_id: projectId, cluster_id: cluster.id!, machinedeployment_id: deployment.id!},
        body: {},
        throwOnError: true,
        // The description of the API lacks the end of the path.
        url: RESTART_URL,
      } as unknown as Parameters<typeof restartMachineDeployment<true>>[0]),
    onSuccess: () => {
      notify.success(`Restarting the ${deployment.name} machine deployment`);
      void queryClient.invalidateQueries({queryKey: deploymentsKey(projectId, cluster.id!)});
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      title="Restart Machine Deployment"
      description={
        <>
          Perform rolling restart of <b>{deployment.name}</b> machine deployment of <b>{cluster.name}</b> cluster?
        </>
      }
      confirmLabel="Restart"
      busy={restart.isPending}
      onConfirm={() => restart.mutate()}
      onOpenChange={open => !open && !restart.isPending && onClose()}
    />
  );
}

const RESTART_URL =
  '/api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/restart';
