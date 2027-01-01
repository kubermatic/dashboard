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

import {
  DataTable,
  Field,
  MultiCombobox,
  RadioGroup,
  RadioGroupItem,
  Section,
  Text,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {Controller, useForm, useWatch, type Control} from 'react-hook-form';
import {useNavigate} from 'react-router';
import {z} from 'zod';
import {
  createMeteringReportConfiguration,
  deleteMeteringReportConfiguration,
  updateMeteringReportConfiguration,
} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {FormDialog} from '@/components/form-dialog';
import {NumberField, TextField} from '@/components/form-fields';
import {useUserSettings} from '@/data/me';
import {notify} from '@/lib/notify';
import {cronExpression, resourceName} from '@/lib/validation';
import {retentionText, SCHEDULES, useSchedules, type Schedule} from './data';

export function Schedules(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const navigate = useNavigate();
  const schedules = useSchedules();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Schedule>();
  const [removing, setRemoving] = useState<Schedule>();

  const columns: ColumnDef<Schedule>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'retention', header: 'Report Retention', cell: ({row}) => retentionText(row.original)},
    {accessorKey: 'interval', header: 'Report Scope'},
    {accessorKey: 'schedule', header: 'Schedule'},
    {id: 'types', header: 'Report Types', enableSorting: false, accessorFn: ({types}) => types?.join(', ')},
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: schedule}}) => (
        <div className="flex justify-end gap-1">
          <RowAction
            id="km-update-schedule-btn"
            label="Update Schedule Configuration"
            icon={<Pencil />}
            allowed
            onClick={() => setEditing(schedule)}
          />
          <RowAction
            id="km-delete-schedule-btn"
            label="Delete Schedule Configuration"
            icon={<Trash2 />}
            allowed
            onClick={() => setRemoving(schedule)}
          />
        </div>
      ),
    },
  ];

  return (
    <Section
      title="Schedules"
      actions={
        <PageAction
          id="km-create-schedule-btn"
          label="Create Schedule"
          icon={<Plus />}
          allowed
          onClick={() => setAdding(true)}
        />
      }
    >
      <Text variant="small" tone="muted" className="mb-4">
        A schedule is a cron expression that describes how often a report should be created. The retention defines how
        many days reports are being stored, the scope is the number of days captured in each report.
      </Text>
      <DataTable
        caption="Schedules"
        data={schedules.data ?? []}
        columns={columns}
        getRowId={schedule => schedule.name}
        onRowClick={schedule => void navigate(`schedule/${schedule.name}`)}
        loading={schedules.isPending}
        error={schedules.data ? undefined : schedules.error}
        onRetry={() => void schedules.refetch()}
        emptyMessage="No schedules available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      {editing && <EditDialog schedule={editing} onClose={() => setEditing(undefined)} />}
      {removing && (
        <DeleteDialog
          title="Delete Schedule Configuration"
          description={
            <>
              Delete <b>{removing.name}</b> schedule permanently? Deleting this will NOT remove reports related to it.
            </>
          }
          onDelete={() => deleteMeteringReportConfiguration({path: {name: removing.name}, throwOnError: true})}
          success={`Deleting the ${removing.name} configuration`}
          invalidate={[SCHEDULES]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </Section>
  );
}

const schedule = z.object({
  schedule: cronExpression,
  interval: z.number('Required').min(1),
  retention: z.number().min(1).nullable(),
  types: z.array(z.string()).min(1, 'Required'),
});
type Configuration = z.infer<typeof schedule>;

const CUSTOM = 'custom';
const TYPES = ['cluster', 'namespace'];

const PRESETS: {value: string; label: string; hint: string; configuration: Omit<Configuration, 'types'>}[] = [
  {
    value: 'daily',
    label: 'Daily',
    hint: 'Create a report every day at 01:00. Each report will be saved for 30 days and then automatically deleted.',
    configuration: {schedule: '0 1 * * *', interval: 1, retention: 30},
  },
  {
    value: 'weekly',
    label: 'Weekly',
    hint: 'Create a report every week at 01:00 on Saturday. Each report will be saved for 90 days and then automatically deleted.',
    configuration: {schedule: '0 1 * * 6', interval: 7, retention: 90},
  },
  {
    value: 'monthly',
    label: 'Monthly',
    hint: 'Create a report every month at 01:00 on 1st day of the month. Each report will be saved for a year (365 days) and then automatically deleted.',
    configuration: {schedule: '0 1 1 * *', interval: 30, retention: 365},
  },
];

/** Without a retention, reports are kept forever. */
const toBody = ({retention, ...rest}: Omit<Configuration, 'types'> & {types?: string[]}) => ({
  ...rest,
  ...(retention && {retention}),
});

const addSchema = z.discriminatedUnion('preset', [
  schedule.extend({preset: z.literal(CUSTOM), name: resourceName('Schedule name')}),
  // The fields of a custom schedule are hidden, so they do not have to be valid.
  z.object({preset: z.enum(PRESETS.map(({value}) => value)), name: resourceName('Schedule name')}),
]);

interface AddValues extends Configuration {
  preset: string;
  name: string;
}

function AddDialog({onClose}: {onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm<AddValues, unknown, z.output<typeof addSchema>>({
    resolver: zodResolver(addSchema as z.ZodType<z.output<typeof addSchema>, AddValues>),
    defaultValues: {preset: 'daily', name: '', schedule: '', interval: 1, retention: null, types: TYPES},
    mode: 'onTouched',
  });
  const preset = useWatch({control, name: 'preset'});

  const save = useMutation({
    mutationFn: (values: z.output<typeof addSchema>) => {
      const configuration =
        'schedule' in values
          ? {
              schedule: values.schedule,
              interval: values.interval,
              retention: values.retention,
              types: values.types,
            }
          : PRESETS.find(({value}) => value === values.preset)!.configuration;
      return createMeteringReportConfiguration({
        path: {name: values.name},
        body: toBody(configuration),
        throwOnError: true,
      });
    },
    onSuccess: () => {
      notify.success('Added schedule configuration');
      void queryClient.invalidateQueries({queryKey: SCHEDULES});
      onClose();
    },
  });

  return (
    <FormDialog
      title="Create Schedule Configuration"
      submitLabel="Create Schedule"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <TextField control={control} name="name" label="Schedule Name" required />
      <Controller
        control={control}
        name="preset"
        render={({field}) => (
          <RadioGroup
            aria-label="Schedule"
            value={field.value}
            onValueChange={value => field.onChange(value)}
            className="flex flex-col gap-3"
          >
            {[...PRESETS, {value: CUSTOM, label: 'Custom Configuration', hint: 'Set a custom report schedule.'}].map(
              ({value, label, hint}) => (
                <label key={value} className="flex items-start gap-2 text-sm">
                  <RadioGroupItem value={value} aria-label={label} className="mt-0.5" />
                  <span className="flex flex-col">
                    {label}
                    <span className="text-xs text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ),
            )}
          </RadioGroup>
        )}
      />
      {preset === CUSTOM && (
        // Both forms have these fields. TypeScript cannot compare the types of the two controls.
        <ConfigurationFields control={control as unknown as Control<Configuration>} />
      )}
    </FormDialog>
  );
}

function EditDialog({schedule: old, onClose}: {schedule: Schedule; onClose: () => void}): ReactNode {
  const queryClient = useQueryClient();
  const {control, handleSubmit} = useForm<Configuration>({
    resolver: zodResolver(schedule),
    defaultValues: {
      schedule: old.schedule ?? '',
      interval: old.interval ?? 1,
      retention: old.retention ?? null,
      types: old.types ?? [],
    },
    mode: 'onTouched',
  });
  const save = useMutation({
    mutationFn: (values: Configuration) =>
      updateMeteringReportConfiguration({path: {name: old.name}, body: toBody(values), throwOnError: true}),
    onSuccess: () => {
      notify.success('Updated schedule configuration');
      void queryClient.invalidateQueries({queryKey: SCHEDULES});
      onClose();
    },
  });
  return (
    <FormDialog
      title="Edit Schedule Configuration"
      description={
        <>
          Edit <b>{old.name}</b> schedule
        </>
      }
      submitLabel="Save Changes"
      busy={save.isPending}
      onSubmit={handleSubmit(values => save.mutate(values))}
      onClose={onClose}
    >
      <ConfigurationFields control={control} />
    </FormDialog>
  );
}

function ConfigurationFields({control}: {control: Control<Configuration>}): ReactNode {
  return (
    <>
      <NumberField
        control={control}
        name="retention"
        label="Report Retention"
        description="Number of days each report is saved, leave the field empty to store reports forever."
        min={1}
        integer
      />
      <NumberField
        control={control}
        name="interval"
        label="Report Scope"
        description="Number of days captured in each report."
        min={1}
        integer
        required
      />
      <TextField
        control={control}
        name="schedule"
        label="Cron Expression"
        description="Cron expression that describes how often a report should be created. Please note that specifying seconds is not supported."
        required
      />
      <Controller
        control={control}
        name="types"
        render={({field, fieldState}) => (
          <Field
            label="Report Types"
            description="Types of reports to generate."
            required
            error={fieldState.error?.message}
          >
            <MultiCombobox options={TYPES} value={field.value} onValueChange={field.onChange} />
          </Field>
        )}
      />
    </>
  );
}
