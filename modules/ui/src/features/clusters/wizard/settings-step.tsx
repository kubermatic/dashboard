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
import {Combobox, Field, Section} from '@kubermatic/ui-kit';
import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import type {Datacenter, Preset} from '@/api/generated';
import type {Provider} from '@/lib/clusters';
import {PROVIDER_FORMS} from '../providers';
import {CloudContext} from '../providers/cloud';
import {DUAL_STACK} from '../spec/values';
import {useProjectPresets} from './data';
import {cloudSpecOf, hasCredentials, withoutCredentials, type WizardValues} from './request';

const DELAY_MS = 500;

interface CloudProviderProps {
  projectId: string;
  provider: Provider;
  datacenter: Datacenter;
  children: ReactNode;
}

/** Tells the fields of the provider what they need to load their options. */
export function CloudProvider({projectId, provider, datacenter, children}: CloudProviderProps): ReactNode {
  const {control} = useFormContext<WizardValues>();
  const [cloud, name, ipFamily, csiDisabled] = useWatch({
    control,
    name: ['cloud', 'preset', 'cluster.ipFamily', 'cluster.disableCsi'],
  });
  const presets = useProjectPresets(projectId, provider, datacenter.metadata?.name ?? '');
  // Typing credentials must not send a request for each character.
  const settings = useSettled(JSON.stringify(cloudSpecOf({provider, cloud})));
  const preset = useMemo<Preset | undefined>(
    () => (name ? (presets.data?.find(item => item.name === name) ?? {name}) : undefined),
    [name, presets.data],
  );
  const value = useMemo(
    () => ({
      projectId,
      datacenter,
      preset,
      spec: JSON.parse(settings) as object,
      dualStack: ipFamily === DUAL_STACK,
      csiDisabled,
    }),
    [projectId, datacenter, preset, settings, ipFamily, csiDisabled],
  );
  return <CloudContext value={value}>{children}</CloudContext>;
}

function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface SettingsStepProps {
  projectId: string;
  provider: Provider;
  datacenter: Datacenter;
}

export function SettingsStep({projectId, provider, datacenter}: SettingsStepProps): ReactNode {
  const {control, setValue, getValues, clearErrors} = useFormContext<WizardValues>();
  const [preset, cloud] = useWatch({control, name: ['preset', 'cloud']});
  const presets = useProjectPresets(projectId, provider, datacenter.metadata?.name ?? '');
  const options = (presets.data ?? []).map(({name = ''}) => ({value: name, label: name}));
  const isBlocked = !preset && hasCredentials(provider, cloud);
  const Fields = PROVIDER_FORMS[provider]?.cluster.Fields;

  const select = (name: string | null): void => {
    setValue('preset', name ?? '', {shouldDirty: true});
    setValue('cloud', withoutCredentials(provider, getValues('cloud')));
    clearErrors('cloud');
  };

  return (
    <Section title="Settings">
      <div className="flex max-w-3xl flex-col gap-4">
        <Field
          label="Provider Preset"
          description={
            isBlocked
              ? 'To use a preset, clear the settings of the provider first.'
              : 'Using provider presets will disable most of the other provider-related fields.'
          }
        >
          <div id="km-wizard-select-preset">
            <Combobox
              aria-label="Provider Preset"
              options={options}
              value={preset || null}
              onValueChange={select}
              clearable
              disabled={isBlocked || (!presets.isPending && options.length === 0)}
              loading={presets.isPending}
              placeholder={
                presets.isPending
                  ? 'Loading...'
                  : options.length === 0
                    ? 'No Provider Presets available'
                    : 'Select preset...'
              }
            />
          </div>
        </Field>
        {Fields && <Fields />}
      </div>
    </Section>
  );
}
