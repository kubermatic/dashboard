//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {Combobox, Field, Input, KeyValueEditor, Textarea, type KeyValuePair} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useForm, useWatch} from 'react-hook-form';
import {z} from 'zod';
import {createPolicyTemplate, type PolicyTemplate, type RawExtension} from '@/api/generated';
import {FormDialog} from '@/components/form-dialog';
import {fromYaml, toYaml, YamlField, yamlText} from '@/components/yaml-field';
import {useProject} from '@/data/projects';
import {toLabels, toPairs} from '@/lib/labels';
import {notify} from '@/lib/notify';
import {required, resourceName} from '@/lib/validation';
import {CheckboxField} from '../cluster-backups/checkbox-field';
import {DEFAULT_POLICY_HINT, ENFORCED_POLICY_HINT, patchPolicyTemplate, templatesKey} from './data';

const SEVERITIES = ['low', 'medium', 'high', 'critical'];

const pairs = z.array(z.custom<KeyValuePair>());
const schema = z.object({
  name: resourceName('Name'),
  title: required,
  description: required,
  severity: z.string(),
  category: z.string(),
  default: z.boolean(),
  enforced: z.boolean(),
  namespacedPolicy: z.boolean(),
  projectLabels: pairs,
  clusterLabels: pairs,
  policySpec: yamlText.pipe(z.string().refine(text => fromYaml(text) !== undefined, 'Required')),
});

type Values = z.infer<typeof schema>;

/** Only labels with a value select something. */
const matchLabels = (labels: KeyValuePair[]): Record<string, string> => toLabels(labels.filter(({value}) => value));

interface TemplateDialogProps {
  mode: 'add' | 'edit' | 'copy';
  /** The template to edit or to copy. */
  template?: PolicyTemplate;
  /** Without a project, the template is global. */
  projectId?: string;
  onClose: () => void;
}

export function TemplateDialog({mode, template, projectId, onClose}: TemplateDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const isEdit = mode === 'edit';
  const {spec} = template ?? {};
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: isEdit ? template?.name : '',
      title: spec?.title ?? '',
      description: spec?.description ?? '',
      severity: spec?.severity ?? '',
      category: spec?.category ?? '',
      default: !!spec?.default,
      enforced: !!spec?.enforced,
      namespacedPolicy: !!spec?.namespacedPolicy,
      projectLabels: toPairs(spec?.target?.projectSelector?.matchLabels),
      clusterLabels: toPairs(spec?.target?.clusterSelector?.matchLabels),
      policySpec: toYaml(spec?.policySpec),
    },
    mode: 'onTouched',
  });
  const {errors} = form.formState;
  const [enforced, namespaced] = useWatch({control: form.control, name: ['enforced', 'namespacedPolicy']});

  const save = useMutation({
    mutationFn: async ({name, projectLabels, clusterLabels, policySpec, ...values}: Values) => {
      const body: PolicyTemplate = {
        name,
        spec: {
          ...values,
          visibility: projectId ? 'Project' : 'Global',
          projectID: projectId ?? '',
          target: {
            ...(!projectId && {projectSelector: {matchLabels: matchLabels(projectLabels)}}),
            clusterSelector: {matchLabels: matchLabels(clusterLabels)},
          },
          policySpec: fromYaml<RawExtension>(policySpec),
        },
      };
      await (isEdit ? patchPolicyTemplate(body) : createPolicyTemplate({body, throwOnError: true}));
      return name;
    },
    onSuccess: name => {
      notify.success(`${isEdit ? 'Updated' : 'Created'} policy template ${name}`);
      void queryClient.invalidateQueries({queryKey: templatesKey(projectId)});
      onClose();
    },
  });

  const labels = (name: 'projectLabels' | 'clusterLabels', label: string): ReactNode => (
    <Controller
      control={form.control}
      name={name}
      render={({field}) => (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{label}</legend>
          <KeyValueEditor value={field.value} onValueChange={field.onChange} addLabel="Add Label" />
        </fieldset>
      )}
    />
  );

  return (
    <FormDialog
      title={isEdit ? 'Edit Policy Template' : 'Create Policy Template'}
      submitLabel={isEdit ? 'Edit Template' : 'Create Template'}
      busy={save.isPending}
      onSubmit={form.handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <Field label="Name" required error={errors.name?.message}>
        <Input autoComplete="off" readOnly={isEdit} {...form.register('name')} />
      </Field>
      <Field label="Title" required error={errors.title?.message}>
        <Input autoComplete="off" {...form.register('title')} />
      </Field>
      <Field label="Description" required error={errors.description?.message}>
        <Textarea rows={3} {...form.register('description')} />
      </Field>
      <Field label="Severity" description="Specify the severity level of the policy">
        <Controller
          control={form.control}
          name="severity"
          render={({field}) => (
            <Combobox
              options={SEVERITIES}
              value={field.value || null}
              clearable={false}
              onValueChange={value => field.onChange(value ?? '')}
            />
          )}
        />
      </Field>
      <Field
        label="Category"
        description="Specify a category to organize and group related policies (e.g., Security, Compliance, Best Practices)."
      >
        <Input autoComplete="off" {...form.register('category')} />
      </Field>
      <Field
        label="Scope"
        description="Defines who is allowed to manage the template. Only admins can manage Global templates. Admins, project owners and project editors can manage Project templates."
      >
        <Input value={projectId ? 'Project' : 'Global'} disabled />
      </Field>
      {projectId && <ProjectField projectId={projectId} />}
      <Controller
        control={form.control}
        name="default"
        render={({field}) => (
          <CheckboxField
            label="Default Policy"
            description={DEFAULT_POLICY_HINT}
            checked={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={form.control}
        name="enforced"
        render={({field}) => (
          <CheckboxField
            label="Enforce Policy"
            description={ENFORCED_POLICY_HINT}
            checked={field.value}
            onChange={checked => {
              field.onChange(checked);
              if (checked) {
                form.setValue('namespacedPolicy', false);
              }
            }}
          />
        )}
      />
      <Controller
        control={form.control}
        name="namespacedPolicy"
        render={({field}) => (
          <CheckboxField
            label="Namespaced Policy"
            description="Enable to scope the policy down to Namespace instead of the default i.e. Cluster scope."
            checked={field.value}
            // Existing templates can have both. Then it must be possible to turn it off.
            disabled={enforced && !namespaced}
            onChange={field.onChange}
          />
        )}
      />
      {!projectId && labels('projectLabels', 'Projects Labels Selector')}
      {labels('clusterLabels', 'Clusters Labels Selector')}
      <Controller
        control={form.control}
        name="policySpec"
        render={({field}) => (
          <YamlField
            label="policySpec"
            description="PolicySpec is the specification of the Kyverno policy that will apply to the user cluster."
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={errors.policySpec?.message}
            required
          />
        )}
      />
    </FormDialog>
  );
}

function ProjectField({projectId}: {projectId: string}): ReactNode {
  return (
    <Field label="Project" description="The project for which the policy template is created.">
      <Input value={useProject(projectId).data?.name ?? projectId} disabled />
    </Field>
  );
}
