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

import {Alert, Button, Combobox, Field, Section} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Controller, useFieldArray, useForm, useWatch, type Control} from 'react-hook-form';
import {z} from 'zod';
import {createResourceQuota, putResourceQuota, type Project, type ResourceQuota} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {FormDialog} from '@/components/form-dialog';
import {CheckField, NumberField, TextField, type Option} from '@/components/form-fields';
import {useProjects} from '@/data/projects';
import {notify} from '@/lib/notify';
import {required} from '@/lib/validation';
import {QUOTAS, useQuotas} from './data';

const ACCELERATOR_PROVIDER = 'kubevirt';
/** An extended resource of Kubernetes: a domain, a slash, and a name. */
const ACCELERATOR =
  /^(?=[^/]{1,253}\/)[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*\/(?=[^/]{1,63}$)[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/;

const limit = z.number().min(0).nullable();

const schema = z
  .object({
    projectId: required,
    cpu: limit,
    memory: limit,
    storage: limit,
    enableAccelerators: z.boolean(),
    accelerators: z
      .array(
        z.object({
          name: required.regex(ACCELERATOR, 'Must be vendor.com/deviceName'),
          limit: z.number('Required').min(0),
        }),
      )
      .superRefine((accelerators, context) => {
        accelerators.forEach(({name}, index) => {
          if (name && accelerators.findIndex(other => other.name === name) < index) {
            context.addIssue({code: 'custom', path: [index, 'name'], message: 'Accelerator name must be unique'});
          }
        });
      }),
  })
  .refine(({cpu, memory, storage, accelerators}) => cpu || memory || storage || accelerators.length > 0, {
    path: ['cpu'],
    error: 'At least one limit (CPU, Memory or Disk) is required',
  });

type Input = z.input<typeof schema>;
type Values = z.output<typeof schema>;

function toValues(quota?: ResourceQuota): Values {
  const {cpu, memory, storage, accelerators = []} = quota?.quota ?? {};
  return {
    projectId: quota?.subjectName ?? '',
    cpu: cpu ?? null,
    memory: memory ?? null,
    storage: storage ?? null,
    enableAccelerators: !!quota?.acceleratorAccountingEnabled,
    accelerators: accelerators.flatMap(({resources}) =>
      Object.entries(resources ?? {}).map(([name, value]) => ({name, limit: Number(value)})),
    ),
  };
}

/** Names are not unique, so equal ones also show their ID. */
function toOptions(projects: Project[]): Option[] {
  return projects.map(({id = '', name = ''}) => {
    const isUnique = projects.filter(other => other.name === name).length === 1;
    return {value: id, label: isUnique ? name : `${name} (${id})`};
  });
}

interface QuotaDialogProps {
  quota?: ResourceQuota;
  hasAccelerators: boolean;
  onClose: () => void;
}

/** Edits the given quota, or adds one for a project. */
export function QuotaDialog({quota, hasAccelerators, onClose}: QuotaDialogProps): ReactNode {
  const queryClient = useQueryClient();
  const projects = useProjects(true);
  const quotas = useQuotas().data ?? [];
  const {control, handleSubmit, formState} = useForm<Input, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: toValues(quota),
    mode: 'onTouched',
  });
  const projectId = useWatch({control, name: 'projectId'});
  // The API has one quota for each project. Adding a second one changes the first.
  const existing = quota ?? quotas.find(({subjectName}) => subjectName === projectId);
  const projectName =
    existing?.subjectHumanReadableName ?? projects.data?.find(({id}) => id === projectId)?.name ?? projectId;
  const title = quota ? 'Edit Project Quota' : 'Add Project Quota';

  const save = useMutation({
    mutationFn: async ({cpu, memory, storage, accelerators, enableAccelerators}: Values): Promise<void> => {
      const resources = Object.fromEntries(accelerators.map(({name, limit}) => [name, String(limit)]));
      const limits = {
        ...(cpu && {cpu}),
        ...(memory && {memory}),
        ...(storage && {storage}),
        // Without the list the API keeps the old one.
        ...(quota && {
          accelerators: accelerators.length > 0 ? [{provider: ACCELERATOR_PROVIDER, resources}] : [],
        }),
        ...(quota && enableAccelerators && !quota.acceleratorAccountingEnabled && {enableAcceleratorAccounting: true}),
      };
      if (existing) {
        await putResourceQuota({path: {quota_name: existing.name ?? ''}, body: limits, throwOnError: true});
      } else {
        await createResourceQuota({
          body: {subjectKind: 'project', subjectName: projectId, quota: limits},
          throwOnError: true,
        });
      }
    },
    onSuccess: () => {
      notify.success(`${existing ? 'Edited' : 'Created'} project quota for ${projectName}`);
      void queryClient.invalidateQueries({queryKey: QUOTAS});
      onClose();
    },
  });

  return (
    <FormDialog
      title={title}
      description={
        quota && (
          <>
            Edit quotas of <b>{projectName}</b> project
          </>
        )
      }
      submitLabel={existing ? 'Save Changes' : title}
      submitId="km-add-quota-dialog-save-btn"
      busy={save.isPending}
      unchanged={!formState.isDirty}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      {!quota && (
        <Controller
          control={control}
          name="projectId"
          render={({field, fieldState}) => (
            <Field label="Project" required error={fieldState.error?.message}>
              <Combobox
                options={toOptions(projects.data ?? [])}
                value={field.value || null}
                onValueChange={value => field.onChange(value ?? '')}
                loading={projects.isPending}
              />
            </Field>
          )}
        />
      )}
      <NumberField control={control} name="cpu" label="CPU" id="km-cpu-input" min={0} integer />
      <NumberField control={control} name="memory" label="Memory (GB)" id="km-memory-input" min={0} />
      <NumberField control={control} name="storage" label="Disk (GB)" id="km-storage-input" min={0} />
      {hasAccelerators && <Accelerators control={control} quota={quota} />}
    </FormDialog>
  );
}

function hintFor(quota?: ResourceQuota): string {
  if (!quota) {
    return 'Accelerator quota can be enabled after the project quota has been created.';
  }
  if (quota.acceleratorAccountingEnabled) {
    return 'Accelerator quota is enabled and cannot be turned off again.';
  }
  if (quota.isDefault) {
    return 'Accelerator quota cannot be enabled on a default project quota. Update the quota values for this project first to make it project-specific.';
  }
  return 'Enable accelerator quota to start accounting. This cannot be undone, and the project quota can no longer be deleted afterwards.';
}

function Accelerators({control, quota}: {control: Control<Input, unknown, Values>; quota?: ResourceQuota}): ReactNode {
  const {fields, append, remove} = useFieldArray({control, name: 'accelerators'});
  const isEnabled = !!quota?.acceleratorAccountingEnabled;
  const canEdit = isEnabled && quota?.status?.globalAcceleratorAccounting?.activationPhase === 'Ready';
  return (
    <Section title="Accelerators">
      <div className="flex flex-col gap-4">
        <CheckField
          control={control}
          name="enableAccelerators"
          label="Enable Accelerator Quota"
          description={hintFor(quota)}
          disabled={!quota || isEnabled || quota.isDefault}
        />
        {isEnabled && !canEdit && (
          <Alert tone="info">
            Accelerator limits can be set once accelerator accounting is active. Existing limits can still be removed.
          </Alert>
        )}
        {fields.map((field, index) => (
          <div key={field.id} className="flex items-end gap-2">
            <div className="grid grow gap-2 sm:grid-cols-[2fr_1fr]">
              <TextField
                control={control}
                name={`accelerators.${index}.name`}
                label="Accelerator"
                required
                disabled={!canEdit}
              />
              <NumberField
                control={control}
                name={`accelerators.${index}.limit`}
                label="Limit"
                id={`km-gpu-limit-input-${index}`}
                required
                min={0}
                integer
                disabled={!canEdit}
              />
            </div>
            <RowAction
              label="Remove accelerator"
              icon={<Trash2 />}
              allowed={isEnabled}
              reason={hintFor(quota)}
              onClick={() => remove(index)}
            />
          </div>
        ))}
        {canEdit && (
          <div className="flex flex-col items-start gap-1">
            <Button type="button" variant="outline" size="sm" onClick={() => append({name: '', limit: 0})}>
              <Plus />
              Add Accelerator
            </Button>
            <p className="text-xs text-muted-foreground">
              Accelerator must match the exact resource name reported by the provider (e.g. nvidia.com/GA100_A30).
            </p>
          </div>
        )}
      </div>
    </Section>
  );
}
