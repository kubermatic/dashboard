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

import {Alert, buttonVariants, Section} from '@kubermatic/ui-kit';
import {ExternalLink, Pencil, RotateCcw} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {getAlertmanager, resetAlertmanager, updateAlertmanager, type Alertmanager, type Cluster} from '@/api/generated';
import {PageAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {YamlFormField} from '@/components/form-fields';
import {requiredYaml} from '@/components/yaml-field';
import {useClusterReady} from '@/data/clusters';
import {decodeBase64, encodeBase64} from '@/lib/base64';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {useAddons} from '../addons/data';
import {useApplications} from '../applications/data';
import {missingExporters, useMlaLinks} from './links';
import {RuleGroups} from './rule-groups';

const alertmanagerKey = (projectId: string, clusterId: string): string[] => ['alertmanager', projectId, clusterId];

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Monitoring, logging and alerting of a cluster. */
export function ClusterMla({projectId, cluster}: Props): ReactNode {
  const clusterId = cluster.id!;
  const path = {project_id: projectId, cluster_id: clusterId};
  const canEdit = usePermission(projectId)('clusters', 'edit');
  const ready = useClusterReady(projectId, cluster);
  const links = useMlaLinks(projectId, cluster);
  const [dialog, setDialog] = useState<'edit' | 'reset'>();

  const {data: config, error} = useQuery({
    queryKey: alertmanagerKey(projectId, clusterId),
    queryFn: async ({signal}) => {
      const {data} = await getAlertmanager({path, signal, throwOnError: true});
      // The generated type is a list of numbers, but Go sends bytes as base64.
      const encoded = data?.spec?.config as unknown as string | undefined;
      return encoded ? decodeBase64(encoded) : '';
    },
    enabled: ready,
  });

  const checksExporters = ready && !!links.grafana && !!cluster.spec?.mla?.monitoringEnabled;
  const addons = useAddons(projectId, clusterId, checksExporters).data;
  const applications = useApplications(projectId, clusterId, checksExporters).data;
  const warning =
    checksExporters && addons && applications
      ? missingExporters([...addons.map(({id}) => id), ...applications.map(({spec}) => spec?.applicationRef?.name)])
      : undefined;

  const action = {
    allowed: canEdit && config !== undefined,
    reason: !canEdit ? NO_PERMISSION : !ready ? 'The cluster is not running.' : (error?.message ?? 'Loading'),
  };
  return (
    <div className="flex flex-col gap-6">
      {warning && <Alert tone="warning">{warning}</Alert>}
      <Section
        title="Alertmanager and Grafana"
        actions={
          <div className="flex flex-wrap gap-2">
            {links.alertmanager && <ToolLink href={links.alertmanager}>Open Alertmanager UI</ToolLink>}
            {links.grafana && <ToolLink href={links.grafana}>Open Grafana UI</ToolLink>}
          </div>
        }
      >
        <div className="flex flex-wrap gap-2">
          <PageAction
            {...action}
            id="km-alertmanager-config-edit-btn"
            label="Edit Alertmanager Config"
            icon={<Pencil />}
            onClick={() => setDialog('edit')}
          />
          <PageAction
            {...action}
            id="km-alertmanager-config-reset-btn"
            label="Reset Alertmanager Config"
            icon={<RotateCcw />}
            onClick={() => setDialog('reset')}
          />
        </div>
      </Section>
      <RuleGroups projectId={projectId} cluster={cluster} ready={ready} canEdit={canEdit} />
      {dialog === 'edit' && (
        <AlertmanagerDialog
          projectId={projectId}
          cluster={cluster}
          config={config ?? ''}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === 'reset' && (
        <DeleteDialog
          title="Reset Alertmanager Config"
          description={
            <>
              Reset Alertmanager config of <b>{cluster.name}</b> cluster to default?
            </>
          }
          confirmLabel="Reset"
          onDelete={() => resetAlertmanager({path, throwOnError: true})}
          success="Reset the Alertmanager config to the default value"
          invalidate={[alertmanagerKey(projectId, clusterId)]}
          onClose={() => setDialog(undefined)}
        />
      )}
    </div>
  );
}

function ToolLink({href, children}: {href: string; children: ReactNode}): ReactNode {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={buttonVariants({variant: 'outline'})}>
      {children}
      <ExternalLink />
    </a>
  );
}

const schema = z.object({config: requiredYaml});

function AlertmanagerDialog(props: Props & {config: string; onClose: () => void}): ReactNode {
  const {projectId, cluster, config, onClose} = props;
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {config},
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: (values: z.infer<typeof schema>) =>
      updateAlertmanager({
        path: {project_id: projectId, cluster_id: cluster.id!},
        body: {spec: {config: encodeBase64(values.config)}} as unknown as Alertmanager,
        throwOnError: true,
      }),
    onSuccess: () => {
      notify.success('Updated the Alertmanager Config');
      void queryClient.invalidateQueries({queryKey: alertmanagerKey(projectId, cluster.id!)});
      onClose();
    },
  });
  return (
    <FormDialog
      title="Edit Alertmanager Config"
      description={
        <>
          Edit Alertmanager config of <b>{cluster.name}</b> cluster
        </>
      }
      submitLabel="Save Changes"
      submitId="km-alertmanager-config-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <YamlFormField control={control} name="config" label="Config" required />
    </FormDialog>
  );
}
