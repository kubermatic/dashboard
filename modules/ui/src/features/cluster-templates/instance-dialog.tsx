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

import {Button, Combobox, Field, NumberInput, Skeleton} from '@kubermatic/ui-kit';
import {ChevronDown, ChevronUp, Pencil} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {edition} from '@edition';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {lazy, Suspense, useState, type ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {z} from 'zod';
import {createClusterTemplateInstance, type ClusterTemplate} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {useClusterTemplates} from '@/data/cluster-templates';
import {useDatacenter} from '@/data/datacenters';
import {getProvider} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';

// It needs the forms of all providers.
const ClusterSummary = lazy(async () => ({
  default: (await import('@/features/clusters/wizard/summary')).ClusterSummary,
}));

const schema = z.object({
  templateId: required,
  replicas: z.number('Number of Clusters is required.').int('Whole number expected.').min(1, 'Minimum is 1.'),
});

interface ClusterFromTemplateDialogProps {
  projectId: string;
  /** Lets the user choose a template when not set. */
  template?: ClusterTemplate;
  onClose: () => void;
}

export function ClusterFromTemplateDialog(props: ClusterFromTemplateDialogProps): ReactNode {
  const {projectId, template: preset, onClose} = props;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showDetails, setShowDetails] = useState(false);
  const templates = useClusterTemplates(projectId);
  const options = (templates.data ?? [])
    .map(({id = '', name = ''}) => ({value: id, label: name}))
    .sort((a, b) => a.label.localeCompare(b.label));
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {templateId: preset?.id ?? '', replicas: 1},
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const templateId = useWatch({control: form.control, name: 'templateId'});
  const template = preset ?? templates.data?.find(({id}) => id === templateId);

  const create = useMutation({
    mutationFn: ({templateId, replicas}: z.output<typeof schema>) =>
      createClusterTemplateInstance({
        path: {project_id: projectId, template_id: templateId},
        body: {replicas},
        throwOnError: true,
      }),
    onSuccess: (_, {replicas}) => {
      notify.success(`Created ${replicas} instance${replicas > 1 ? 's' : ''} from ${template?.name} template`);
      void queryClient.invalidateQueries({queryKey: ['clusters', projectId]});
      onClose();
      void navigate(`/projects/${projectId}/clusters`);
    },
  });

  const customize = (id: string): void => {
    onClose();
    void navigate(`/projects/${projectId}/wizard?${new URLSearchParams({clusterTemplateID: id})}`, {
      state: {mode: 'customize-cluster-template'},
    });
  };

  return (
    <FormDialog
      title="Create Cluster From Template"
      description={
        preset && (
          <>
            Create Clusters from <b>{preset.name}</b> template
          </>
        )
      }
      submitLabel="Create Cluster"
      submitId="km-create-template-instance-btn"
      busy={create.isPending}
      onSubmit={form.handleSubmit(values => create.mutate(values))}
      onClose={onClose}
    >
      {!preset && (
        <Controller
          control={form.control}
          name="templateId"
          render={({field}) => (
            <Field label="Cluster Template" required error={errors.templateId?.message}>
              <Combobox
                options={options}
                value={field.value || null}
                onValueChange={value => field.onChange(value ?? '')}
                loading={templates.isPending}
                placeholder="Select cluster template..."
                emptyMessage="No Cluster Templates Available"
              />
            </Field>
          )}
        />
      )}
      <Controller
        control={form.control}
        name="replicas"
        render={({field}) => (
          <Field label="Number of Clusters" required error={errors.replicas?.message}>
            <NumberInput min={1} allowOutOfRange value={field.value} onValueChange={field.onChange} />
          </Field>
        )}
      />
      {edition.QuotaEstimate && <edition.QuotaEstimate projectId={projectId} />}
      {template && (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={showDetails}
              onClick={() => setShowDetails(!showDetails)}
            >
              {showDetails ? <ChevronUp /> : <ChevronDown />}
              {showDetails ? 'Hide' : 'Show'} cluster template details
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => customize(template.id!)}>
              <Pencil />
              Customize Template
            </Button>
          </div>
          {showDetails && <TemplateDetails template={template} />}
        </>
      )}
    </FormDialog>
  );
}

function TemplateDetails({template}: {template: ClusterTemplate}): ReactNode {
  const {cluster = {}, nodeDeployment, userSshKeys, applications} = template;
  const provider = getProvider(cluster);
  const datacenter = useDatacenter(cluster.spec?.cloud?.dc);
  return (
    provider && (
      <Suspense fallback={<Skeleton role="status" aria-label="Loading" className="h-40 w-full" />}>
        <ClusterSummary
          cluster={cluster}
          nodeDeployment={nodeDeployment}
          applications={applications}
          sshKeys={userSshKeys}
          provider={provider}
          datacenter={datacenter}
        />
      </Suspense>
    )
  );
}
