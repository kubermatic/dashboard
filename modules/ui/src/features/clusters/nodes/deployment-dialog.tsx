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

import {zodResolver} from '@hookform/resolvers/zod';
import {Alert, Dialog, DialogContent, DialogHeader, DialogTitle, Spinner} from '@kubermatic/ui-kit';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useMemo, useState, type ReactNode} from 'react';
import {FormProvider, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  createMachineDeployment,
  patchMachineDeployment,
  type Cluster,
  type Datacenter,
  type NodeDeployment,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {useDatacenter} from '@/data/datacenters';
import {getProvider, type Provider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {CloudContext} from '../providers/cloud';
import {deploymentsKey} from './data';
import {NodesFields, useNodeDefaults} from './form';
import {nodesSchema, replacesMachines, toDeploymentPatch, toNodeDeployment, type NodesValues} from './model';

interface DeploymentDialogProps {
  projectId: string;
  cluster: Cluster;
  /** Adds a new one when not set. */
  deployment?: NodeDeployment;
  onClose: () => void;
}

/** Adds or edits a machine deployment. Render it only while it is open. */
export function DeploymentDialog(props: DeploymentDialogProps): ReactNode {
  const {projectId, cluster, onClose} = props;
  // The list is loaded again while the dialog is open.
  const [deployment] = useState(props.deployment);
  const provider = getProvider(cluster)!;
  const datacenter = useDatacenter(cluster.spec?.cloud?.dc);
  const defaults = useNodeDefaults({provider, datacenter, projectId, deployment});
  if (defaults && datacenter) {
    return <DeploymentForm {...props} {...{deployment, provider, datacenter, defaults}} />;
  }
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deployment ? 'Edit' : 'Add'} Machine Deployment</DialogTitle>
        </DialogHeader>
        <Spinner label="Loading" className="m-auto" />
      </DialogContent>
    </Dialog>
  );
}

interface DeploymentFormProps extends DeploymentDialogProps {
  provider: Provider;
  datacenter: Datacenter;
  defaults: NodesValues;
}

function DeploymentForm(props: DeploymentFormProps): ReactNode {
  const {projectId, cluster, deployment, onClose, provider, datacenter} = props;
  const queryClient = useQueryClient();
  const [defaults] = useState(props.defaults);
  const [isExceeded, setExceeded] = useState(false);
  const cloudSpec = (cluster.spec?.cloud?.[provider as keyof typeof cluster.spec.cloud] ?? {}) as object;
  const schema = useMemo(
    () =>
      z.object({
        nodes: nodesSchema(provider).refine(({kubelet}) => kubelet || provider === 'edge', {
          path: ['kubelet'],
          message: 'Required',
        }),
      }),
    [provider],
  );
  const form = useForm({resolver: zodResolver(schema), defaultValues: {nodes: defaults}, mode: 'onTouched'});
  const nodes = useWatch({control: form.control, name: 'nodes'}) as NodesValues;
  const toRequest = (values: NodesValues): NodeDeployment => toNodeDeployment(values, provider, cloudSpec);

  const save = useMutation({
    mutationFn: async (values: NodesValues) => {
      const path = {project_id: projectId, cluster_id: cluster.id!};
      const next = toRequest(values);
      return deployment
        ? patchMachineDeployment({
            path: {...path, machinedeployment_id: deployment.id!},
            body: toDeploymentPatch(next, toRequest(defaults)) as Record<string, unknown>,
            throwOnError: true,
          })
        : createMachineDeployment({path, body: next, throwOnError: true});
    },
    onSuccess: () => {
      notify.success(
        deployment ? `Updated the ${deployment.name} machine deployment` : 'Created the machine deployment',
      );
      const key = deploymentsKey(projectId, cluster.id!);
      void queryClient.invalidateQueries({queryKey: key});
      void queryClient.invalidateQueries({queryKey: ['machine-deployment', projectId, cluster.id]});
      onClose();
    },
  });

  // The generated type is an object, but the API sends a string.
  const clusterVersion = cluster.spec?.version as string | undefined;
  return (
    <FormDialog
      title={`${deployment ? 'Edit' : 'Add'} Machine Deployment`}
      description={
        deployment ? (
          <>
            Edit <b>{deployment.name}</b> machine deployment of <b>{cluster.name}</b> cluster
          </>
        ) : (
          <>
            Add machine deployment to <b>{cluster.name}</b> cluster
          </>
        )
      }
      submitLabel={deployment ? 'Save Changes' : 'Add Machine Deployment'}
      busy={save.isPending}
      unchanged={isExceeded}
      onSubmit={form.handleSubmit(({nodes}) => save.mutate(nodes))}
      onClose={onClose}
    >
      <CloudContext
        value={{
          projectId,
          clusterId: cluster.id,
          datacenter,
          spec: cloudSpec,
          dualStack: cluster.spec?.clusterNetwork?.ipFamily === 'IPv4+IPv6',
          csiDisabled: cluster.spec?.disableCsiDriver,
        }}
      >
        <FormProvider {...form}>
          <NodesFields
            provider={provider}
            mode="dialog"
            clusterVersion={clusterVersion}
            previous={deployment && defaults}
            onQuotaExceeded={setExceeded}
          />
        </FormProvider>
      </CloudContext>
      {deployment && replacesMachines(toRequest(nodes), toRequest(defaults)) && (
        <Alert tone="warning">Changed node settings, Nodes will be recreated.</Alert>
      )}
    </FormDialog>
  );
}
