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

import {CodeBlock, EmptyState, ErrorState, Spinner} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {useForm} from 'react-hook-form';
import {z} from 'zod';
import {ApiError} from '@/api/errors';
import {
  createGatekeeperConfig,
  deleteGatekeeperConfig,
  getGatekeeperConfig,
  patchGatekeeperConfig,
  type Cluster,
  type GatekeeperConfig as Config,
  type GatekeeperConfigSpec,
} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {YamlFormField} from '@/components/form-fields';
import {fromYaml, requiredYaml, toYaml} from '@/components/yaml-field';
import {replacePatch} from '@/lib/merge-patch';
import {notify} from '@/lib/notify';
import {NO_PERMISSION, usePermission} from '@/lib/permissions';
import {OPA_NOT_READY, useOpaReady} from './ready';

const configKey = (projectId: string, clusterId: string): string[] => ['gatekeeper-config', projectId, clusterId];

interface Props {
  projectId: string;
  cluster: Cluster;
}

/** Configuration of the OPA Gatekeeper of a cluster. */
export function GatekeeperConfig({projectId, cluster}: Props): ReactNode {
  const path = {project_id: projectId, cluster_id: cluster.id!};
  const canEdit = usePermission(projectId)('clusters', 'edit');
  const ready = useOpaReady(projectId, cluster);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const {data, error, refetch} = useQuery({
    queryKey: configKey(projectId, cluster.id!),
    queryFn: async ({signal}): Promise<Config | null> => {
      try {
        return (await getGatekeeperConfig({path, signal, throwOnError: true})).data as Config;
      } catch (problem) {
        // There is no configuration until somebody adds one.
        if (problem instanceof ApiError && problem.status === 404) {
          return null;
        }
        throw problem;
      }
    },
    enabled: ready,
  });

  let content: ReactNode;
  if (data === undefined) {
    content = error ? (
      <ErrorState error={error} onRetry={() => void refetch()} />
    ) : (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner /> {!ready && OPA_NOT_READY}
      </div>
    );
  } else if (data === null) {
    content = (
      <EmptyState
        title="No config found."
        action={
          <PageAction
            id="km-gatekeeper-config-add-btn"
            label="Add Gatekeeper Config"
            icon={<Plus />}
            allowed={ready && canEdit}
            reason={canEdit ? OPA_NOT_READY : NO_PERMISSION}
            onClick={() => setEditing(true)}
          />
        }
      />
    );
  } else {
    content = (
      <CodeBlock
        language="yaml"
        copyable
        actions={
          <>
            <RowAction
              id="km-gatekeeper-config-edit-btn"
              label="Edit Gatekeeper Config"
              icon={<Pencil />}
              allowed={canEdit}
              onClick={() => setEditing(true)}
            />
            <RowAction
              id="km-gatekeeper-config-delete-btn"
              label="Delete Gatekeeper Config"
              icon={<Trash2 />}
              allowed={canEdit}
              onClick={() => setDeleting(true)}
            />
          </>
        }
      >
        {toYaml(data.spec ?? {})}
      </CodeBlock>
    );
  }

  return (
    <>
      {content}
      {editing && (
        <ConfigDialog
          projectId={projectId}
          cluster={cluster}
          config={data ?? undefined}
          onClose={() => setEditing(false)}
        />
      )}
      {deleting && (
        <DeleteDialog
          title="Delete Gatekeeper Config"
          description={
            <>
              Delete OPA gatekeeper config of <b>{cluster.name}</b> cluster permanently?
            </>
          }
          onDelete={() => deleteGatekeeperConfig({path, throwOnError: true})}
          success="Deleting the Gatekeeper config"
          invalidate={[configKey(projectId, cluster.id!)]}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  );
}

const schema = z.object({spec: requiredYaml});

function ConfigDialog(props: Props & {config?: Config; onClose: () => void}): ReactNode {
  const {projectId, cluster, config, onClose} = props;
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm({
    resolver: zodResolver(schema),
    defaultValues: {spec: toYaml(config?.spec)},
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: async (values: z.infer<typeof schema>): Promise<unknown> => {
      const path = {project_id: projectId, cluster_id: cluster.id!};
      const spec = fromYaml<GatekeeperConfigSpec>(values.spec) ?? {};
      return config
        ? patchGatekeeperConfig({path, body: {spec: replacePatch(spec, config.spec)}, throwOnError: true})
        : createGatekeeperConfig({path, body: {spec}, throwOnError: true});
    },
    onSuccess: () => {
      notify.success(`${config ? 'Updated' : 'Created'} the Gatekeeper config`);
      void queryClient.invalidateQueries({queryKey: configKey(projectId, cluster.id!)});
      onClose();
    },
  });
  return (
    <FormDialog
      title={config ? 'Edit Gatekeeper Config' : 'Add Gatekeeper Config'}
      description={
        config && (
          <>
            Edit OPA gatekeeper config of <b>{cluster.name}</b> cluster
          </>
        )
      }
      submitLabel={config ? 'Save Changes' : 'Add Gatekeeper Config'}
      submitId="km-gatekeeper-config-dialog-btn"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <YamlFormField control={control} name="spec" label="Spec" required />
    </FormDialog>
  );
}
