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
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {
  createClusterTemplate,
  updateClusterTemplate,
  type Application,
  type Cluster,
  type ClusterTemplate,
  type CreateClusterTemplateData,
  type NodeDeployment,
  type SshKey,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {TextField} from '@/components/form-fields';
import {RoleField} from '@/components/role-field';
import {clusterTemplatesKey} from '@/data/cluster-templates';
import {useMe} from '@/data/me';
import {resourceName} from '@/lib/validation';

const SCOPES = [
  {value: 'user', label: 'User', description: 'Appears in all projects, but is visible only to you'},
  {value: 'project', label: 'Project', description: 'Appears only in this project, useable by everyone'},
];
const GLOBAL = {value: 'global', label: 'Global', description: 'Appears in every project, useable by everyone'};

const schema = z.object({name: resourceName('Name'), scope: z.string()});

interface SaveClusterTemplateDialogProps {
  projectId: string;
  cluster: Cluster;
  nodeDeployment: NodeDeployment;
  applications: Application[];
  sshKeys: SshKey[];
  /** Name and scope of the template that the settings come from. */
  name?: string;
  scope?: string;
  /** The template to overwrite. Creates a new one when not set. */
  templateId?: string;
  onSaved: (template: ClusterTemplate) => void;
  onClose: () => void;
}

/** Saves the settings of the cluster wizard as a template. */
export function SaveClusterTemplateDialog(props: SaveClusterTemplateDialogProps): ReactNode {
  const {projectId, cluster, nodeDeployment, applications, sshKeys, templateId, onSaved, onClose} = props;
  const queryClient = useQueryClient();
  const isAdmin = !!useMe()?.isAdmin;
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {name: props.name ?? '', scope: props.scope ?? 'user'},
    mode: 'onTouched',
  });
  const scope = useWatch({control: form.control, name: 'scope'});

  const save = useMutation({
    mutationFn: async ({name, scope}: z.infer<typeof schema>) => {
      // Templates do not support encryption.
      const spec = {...cluster.spec};
      delete spec.encryptionConfiguration;
      const body = {
        name,
        scope,
        cluster: {...cluster, spec},
        nodeDeployment,
        userSshKeys: sshKeys.map(({name, id}) => ({name, id})),
        applications,
      } as CreateClusterTemplateData['body'];
      const path = {project_id: projectId};
      const response = templateId
        ? await updateClusterTemplate({path: {...path, template_id: templateId}, body, throwOnError: true})
        : await createClusterTemplate({path, body, throwOnError: true});
      return response.data as ClusterTemplate;
    },
    onSuccess: template => {
      void queryClient.invalidateQueries({queryKey: clusterTemplatesKey(projectId)});
      onSaved(template);
    },
  });

  return (
    <FormDialog
      title="Save Cluster Template"
      submitLabel="Save Cluster Template"
      submitId="km-save-template-confirm-btn"
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <TextField control={form.control} name="name" id="km-save-template-name" label="Name" required />
      <Controller
        control={form.control}
        name="scope"
        render={({field}) => (
          <RoleField
            label="Scope"
            roles={isAdmin ? [...SCOPES, GLOBAL] : SCOPES}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      {scope !== 'project' && sshKeys.length > 0 && (
        <Alert tone="warning">SSH keys will not be saved in cluster templates that are not in the project scope.</Alert>
      )}
      {cluster.spec?.encryptionConfiguration?.enabled && (
        <Alert tone="warning">
          Encryption at Rest is enabled on this cluster, but it will be disabled when saving it as a template, since
          templates don’t support encryption.
        </Alert>
      )}
    </FormDialog>
  );
}
