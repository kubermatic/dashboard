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
import {ConfirmDialog, Field, Input, KeyValueEditor, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useState, type FormEvent, type ReactNode} from 'react';
import {
  createProject,
  deleteProject,
  listSystemLabels,
  updateProject,
  type Project,
  type ResourceLabelMap,
} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {SystemName} from '@/components/logos';
import {useAdminSettings} from '@/data/settings';
import {labelErrors, toLabels, toPairs} from '@/lib/labels';
import {notify} from '@/lib/notify';

const OPERATING_SYSTEMS = [
  ['ubuntu', 'Ubuntu'],
  ['flatcar', 'Flatcar'],
  ['amzn2', 'Amazon Linux 2'],
  ['rhel', 'RHEL'],
  ['rockylinux', 'Rocky Linux'],
] as const;

/** Creates a project, or changes the given one. */
export function ProjectDialog({project, onClose}: {project?: Project; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const {allowedOperatingSystems: enabled} = useAdminSettings();
  const [name, setName] = useState(project?.name ?? '');
  const [labels, setLabels] = useState(() => toPairs(project?.labels));
  // Undefined until the user changes the selection.
  const [systems, setSystems] = useState<string[]>();
  const [submitted, setSubmitted] = useState(false);

  const restricted = useQuery({
    queryKey: ['system-labels'],
    queryFn: async ({signal}) => (await listSystemLabels({signal, throwOnError: true})).data as ResourceLabelMap,
    staleTime: Infinity,
  }).data?.project;

  const errors = labelErrors(labels, restricted);
  const offered = OPERATING_SYSTEMS.filter(([id]) => enabled?.[id]);
  const saved = project?.spec?.allowedOperatingSystems;
  const isRestricted = Object.keys(saved ?? {}).length > 0;
  const selected = systems ?? offered.map(([id]) => id).filter(id => !isRestricted || saved?.[id]);

  const save = useMutation({
    mutationFn: async () => {
      // An update replaces the whole list. Without a change by the user, send back what is stored: it can
      // contain systems that are not offered here because the administrator has disabled them.
      const list = project && !systems ? saved : Object.fromEntries(selected.map(id => [id, true]));
      const body = {name, labels: toLabels(labels), spec: {allowedOperatingSystems: list}};
      const response = project
        ? await updateProject({path: {project_id: project.id!}, body, throwOnError: true})
        : await createProject({body, throwOnError: true});
      return response.data as Project;
    },
    onSuccess: () => {
      notify.success(project ? `Updated the ${name} project` : `Added the ${name} project`);
      void queryClient.invalidateQueries({queryKey: ['projects']});
      void queryClient.invalidateQueries({queryKey: ['project', project?.id]});
      onClose();
    },
  });

  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    setSubmitted(true);
    if (name && !errors) {
      save.mutate();
    }
  };

  return (
    <FormDialog
      title={project ? 'Edit Project' : 'Add Project'}
      submitLabel={project ? 'Save Changes' : 'Add Project'}
      submitId={project ? 'km-edit-project-dialog-edit-btn' : 'km-add-project-dialog-save'}
      busy={save.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Field label="Name" required error={submitted && !name && 'Required'}>
        <Input
          id={project ? 'km-edit-project-dialog-input' : 'km-add-project-dialog-input'}
          autoComplete="off"
          value={name}
          onChange={event => setName(event.target.value)}
        />
      </Field>
      {offered.length > 0 && (
        <Group
          label="Allowed Operating Systems"
          description="Machines in this project can use these systems, if the cloud provider supports them. Without a selection, all are allowed."
        >
          <ToggleGroup
            multiple
            className="h-auto flex-wrap"
            aria-label="Allowed Operating Systems"
            value={selected}
            onValueChange={value => setSystems(value as string[])}
          >
            {offered.map(([id, label]) => (
              <ToggleGroupItem key={id} value={id}>
                <SystemName system={id}>{label}</SystemName>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Group>
      )}
      <Group label="Labels">
        <KeyValueEditor value={labels} errors={errors} onValueChange={setLabels} addLabel="Add Label" />
      </Group>
    </FormDialog>
  );
}

// A Field names one control. This is for several controls that belong together.
function Group(props: {label: string; description?: string; children: ReactNode}): ReactNode {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{props.label}</legend>
      {props.children}
      {props.description && <p className="text-sm text-muted-foreground">{props.description}</p>}
    </fieldset>
  );
}

export function DeleteProjectDialog({project, onClose}: {project: Project; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteProject({path: {project_id: project.id!}, throwOnError: true}),
    onSuccess: () => {
      notify.success(`Deleting the ${project.name} project`);
      void queryClient.invalidateQueries({queryKey: ['projects']});
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      tone="destructive"
      title="Delete Project"
      description={
        <>
          Delete <b>{project.name}</b> project permanently?
        </>
      }
      confirmLabel="Delete Project"
      verification={{value: project.name ?? '', label: 'Project Name'}}
      busy={remove.isPending}
      onConfirm={() => remove.mutate()}
      onOpenChange={open => !open && onClose()}
    />
  );
}
