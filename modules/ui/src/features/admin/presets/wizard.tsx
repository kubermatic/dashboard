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

import {
  Alert,
  Autocomplete,
  Button,
  DescriptionItem,
  DescriptionList,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  MultiCombobox,
  Stepper,
  ToggleGroup,
  ToggleGroupItem,
} from '@kubermatic/ui-kit';
import {zodResolver} from '@hookform/resolvers/zod';
import {useMutation, useQueryClient} from '@tanstack/react-query';
import {useState, type FormEvent, type ReactNode} from 'react';
import {Controller, useForm, useWatch, type Control} from 'react-hook-form';
import {z} from 'zod';
import {createPreset, updatePreset, type Preset, type PresetBody} from '@/api/generated';
import {CheckField, NumberField, SelectField, TagsField, TextField} from '@/components/form-fields';
import {useDatacenters} from '@/data/datacenters';
import {useProjects} from '@/data/projects';
import {deprecation, providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {required, resourceName} from '@/lib/validation';
import {ALL_PRESETS, usePresetProviders} from './data';
import {
  missingFields,
  PRESET_PROVIDERS,
  presetFields,
  toProviderSpec,
  type FieldValues,
  type PresetField,
} from './providers';

const DOMAIN = /^(?!-)[A-Za-z0-9-]+([-.][a-z0-9]+)*\.[A-Za-z]{2,}$/;
const EMAIL = /^\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const EXTERNAL = ['aks', 'eks', 'gke'];

interface Values {
  name: string;
  requiredEmails: string[];
  projects: string[];
  hide: boolean;
  provider: string;
  /** The kind of credentials. Empty for the first one. */
  credentials: string;
  settings: FieldValues;
  datacenter: string;
  isCustomizable: boolean;
}

const schemaFor = (name: z.ZodString): z.ZodType<Values, Values> =>
  z
    .object({
      name,
      requiredEmails: z
        .array(z.string())
        .refine(values => values.every(value => DOMAIN.test(value) || EMAIL.test(value)), {
          error: 'Input has to be a valid domain like kubermatic.com or emails',
        }),
      projects: z.array(z.string()),
      hide: z.boolean(),
      provider: required,
      credentials: z.string(),
      settings: z.record(z.string(), z.custom<FieldValues[string]>()),
      datacenter: z.string(),
      isCustomizable: z.boolean(),
    })
    .superRefine(({provider, credentials, settings}, context) => {
      for (const name of missingFields(presetFields(provider, credentials), settings)) {
        context.addIssue({code: 'custom', path: ['settings', name], message: 'Required'});
      }
    });

const createSchema = schemaFor(resourceName('Preset name'));
/** The name of an existing preset is not an input. */
const updateSchema = schemaFor(z.string());

/** What is specific for a provider. Choosing another provider starts again with this. */
const NO_SETTINGS = {credentials: '', settings: {}, datacenter: '', isCustomizable: false};

const STEPS = [
  {value: 'preset', label: 'Preset'},
  {value: 'provider', label: 'Provider'},
  {value: 'settings', label: 'Settings'},
];
const TEXTS = {
  create: {title: 'Create Preset', submit: 'Create'},
  add: {title: 'Add Preset Provider', submit: 'Add'},
  edit: {title: 'Edit Preset Provider', submit: 'Save Changes'},
};

type WizardProps = {onClose: () => void} & (
  {mode: 'create'; preset?: undefined} | {mode: 'add' | 'edit'; preset: Preset}
);

/** Creates a preset with one provider, or adds or replaces a provider of the given preset. */
export function PresetWizard({mode, preset, onClose}: WizardProps): ReactNode {
  const queryClient = useQueryClient();
  const steps = mode === 'create' ? STEPS : STEPS.slice(1);
  const [step, setStep] = useState(0);
  const available = usePresetProviders();
  const existing = (preset?.providers ?? []).map(({name}) => name as string);
  const providers = (mode === 'edit' ? existing : available.filter(name => !existing.includes(name))).toSorted((a, b) =>
    providerName(a).localeCompare(providerName(b)),
  );

  const {control, handleSubmit, trigger, getValues, reset} = useForm<Values>({
    resolver: zodResolver(mode === 'create' ? createSchema : updateSchema),
    defaultValues: {
      name: preset?.name ?? '',
      requiredEmails: [],
      projects: [],
      hide: false,
      provider: '',
      ...NO_SETTINGS,
    },
    mode: 'onTouched',
  });
  const provider = useWatch({control, name: 'provider'});

  const save = useMutation({
    mutationFn: (values: Values) => {
      const {provider, datacenter} = values;
      const spec = {
        ...(mode === 'create' && {
          enabled: !values.hide,
          ...(values.requiredEmails.length > 0 && {requiredEmails: values.requiredEmails}),
          ...(values.projects.length > 0 && {projects: values.projects}),
        }),
        [provider]: {
          ...toProviderSpec(provider, values.credentials, values.settings),
          ...(datacenter && {datacenter}),
          ...(values.isCustomizable && {isCustomizable: true}),
        },
      };
      const request = {
        path: {provider_name: provider},
        // The name belongs into the metadata, which the generated type does not know.
        body: {metadata: {name: values.name}, spec} as PresetBody,
        throwOnError: true,
      } as const;
      return mode === 'create' ? createPreset(request) : updatePreset(request);
    },
    onSuccess: (_, {name}) => {
      notify.success(`${mode === 'create' ? 'Created' : 'Updated'} the ${name} preset`);
      void queryClient.invalidateQueries({queryKey: ALL_PRESETS});
      onClose();
    },
  });

  const current = steps[step]!.value;
  const next = async (): Promise<void> => {
    if (current !== 'preset' || (await trigger(['name', 'requiredEmails']))) {
      setStep(step + 1);
    }
  };
  const chooseProvider = (name: string): void => {
    if (name !== provider) {
      reset({...getValues(), ...NO_SETTINGS, provider: name});
    }
    setStep(step + 1);
  };
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    if (current === 'settings') {
      void handleSubmit(values => save.mutate(values))(event);
      return;
    }
    event.preventDefault();
    if (current === 'preset' || provider) {
      void next();
    }
  };

  const {title, submit: submitLabel} = TEXTS[mode];
  return (
    <Dialog open onOpenChange={open => !open && !save.isPending && onClose()}>
      <DialogContent size="lg">
        <form noValidate onSubmit={submit} className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{describe(mode, current, preset?.name)}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <Stepper steps={steps} value={current} />
            {current === 'preset' && <PresetStep control={control} />}
            {current === 'provider' && (
              <div className="grid gap-2 sm:grid-cols-3">
                {providers.map(name => (
                  <Button
                    key={name}
                    type="button"
                    variant={name === provider ? 'default' : 'outline'}
                    aria-pressed={name === provider}
                    onClick={() => chooseProvider(name)}
                  >
                    {/* The Cypress tests click two levels above the ID. */}
                    <span>
                      <span id={`km-settings-preset-dialog-provider-${name}`}>{providerName(name)}</span>
                    </span>
                  </Button>
                ))}
              </div>
            )}
            {current === 'settings' && <SettingsStep control={control} isNew={mode === 'create'} />}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
              Cancel
            </Button>
            {step > 0 && (
              <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            {current === 'settings' ? (
              <Button
                key="submit"
                type="submit"
                id="km-settings-preset-create-btn"
                disabled={save.isPending}
                aria-busy={save.isPending}
              >
                {submitLabel}
              </Button>
            ) : (
              <Button
                key="next"
                type="submit"
                id="km-settings-preset-next-btn"
                disabled={current === 'provider' && !provider}
              >
                Next
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function describe(mode: 'create' | 'add' | 'edit', step: string, preset?: string): ReactNode {
  const name = <b>{preset}</b>;
  if (mode === 'create') {
    return 'Create a Preset with a single provider and add the other providers later.';
  }
  if (mode === 'add') {
    return step === 'provider' ? (
      <>Add provider to {name} preset</>
    ) : (
      <>Specify provider settings for {name} provider preset</>
    );
  }
  return step === 'provider' ? (
    <>Choose a provider of {name} provider preset to edit</>
  ) : (
    <>Edit provider settings of {name} provider preset</>
  );
}

function PresetStep({control}: {control: Control<Values>}): ReactNode {
  const projects = useProjects(true);
  return (
    <>
      <TextField control={control} name="name" label="Preset Name" id="km-settings-preset-name-input" required />
      <h3 className="text-sm font-medium">Optional Settings</h3>
      <TagsField
        control={control}
        name="requiredEmails"
        label="Restrict to Domains and Emails"
        placeholder="Domains..."
      />
      <Controller
        control={control}
        name="projects"
        render={({field}) => (
          <Field label="Restrict Preset to Projects">
            <MultiCombobox
              options={(projects.data ?? []).map(({id = '', name = ''}) => ({value: id, label: name}))}
              value={field.value}
              onValueChange={field.onChange}
              loading={projects.isPending}
            />
          </Field>
        )}
      />
      <CheckField
        control={control}
        name="hide"
        label="Hide upon creation"
        description="Controls if the Preset should be enabled or disabled after creation. Disabled Presets cannot be used to create new clusters."
      />
    </>
  );
}

function SettingsStep({control, isNew}: {control: Control<Values>; isNew: boolean}): ReactNode {
  const [name, requiredEmails, hide, provider, chosen] = useWatch({
    control,
    name: ['name', 'requiredEmails', 'hide', 'provider', 'credentials'],
  });
  const datacenters = useDatacenters();
  const kinds = PRESET_PROVIDERS[provider]?.credentials;
  const credentials = chosen || (kinds?.[0]?.value ?? '');
  const notice = deprecation(provider);

  return (
    <>
      {isNew && (
        <DescriptionList>
          <DescriptionItem term="Preset Name">{name}</DescriptionItem>
          {requiredEmails.length > 0 && (
            <DescriptionItem term="Restrict Preset Group to Domain(s)">{requiredEmails.join(', ')}</DescriptionItem>
          )}
          {hide && <DescriptionItem term="Hide upon creation">Yes</DescriptionItem>}
        </DescriptionList>
      )}
      <h3 className="text-sm font-medium">{providerName(provider)}</h3>
      {notice && <Alert tone="warning">{notice}</Alert>}
      {kinds && (
        <Controller
          control={control}
          name="credentials"
          render={({field}) => (
            <ToggleGroup
              aria-label="Type of the credentials"
              value={[credentials]}
              // Clicking the active entry again gives an empty list. One entry always stays active.
              onValueChange={([value]) => value && field.onChange(value)}
            >
              {kinds.map(({value, label}) => (
                <ToggleGroupItem key={value} value={value}>
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        />
      )}
      {presetFields(provider, credentials).map(field => (
        <SettingField key={`${provider}/${credentials}/${field.name}`} control={control} field={field} />
      ))}
      {provider === 'openstack' && (
        <CheckField
          control={control}
          name="isCustomizable"
          label="Customizable Preset"
          description="Allow customization of non-credential settings during cluster creation."
        />
      )}
      {!EXTERNAL.includes(provider) && (
        <Controller
          control={control}
          name="datacenter"
          render={({field}) => (
            <Field label="Restrict to Datacenter">
              <Autocomplete
                options={(datacenters.data ?? [])
                  .filter(({spec}) => spec?.provider === provider)
                  .map(({metadata}) => metadata?.name ?? '')}
                value={field.value}
                onValueChange={field.onChange}
                loading={datacenters.isPending}
              />
            </Field>
          )}
        />
      )}
    </>
  );
}

function SettingField({control, field}: {control: Control<Values>; field: PresetField}): ReactNode {
  const {kind, alternative, options = [], secret, ...rest} = field;
  const other = useWatch({control, name: `settings.${alternative}`, disabled: !alternative});
  const props = {
    control,
    name: `settings.${field.name}` as const,
    id: rest.id,
    label: rest.label,
    description: rest.description,
    placeholder: rest.placeholder,
    required: rest.required || (!!alternative && !other),
    disabled: !!alternative && !!other,
  };
  switch (kind) {
    case 'tags':
      return <TagsField {...props} />;
    case 'port':
      return <NumberField {...props} min={0} max={65535} integer />;
    case 'select':
      return <SelectField {...props} options={options} clearable />;
    default:
      return <TextField {...props} secret={secret} multiline={kind === 'file'} />;
  }
}
