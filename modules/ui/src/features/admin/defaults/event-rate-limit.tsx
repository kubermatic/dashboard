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

import {Button, Spinner} from '@kubermatic/ui-kit';
import {Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {
  getAdmissionPluginsConfiguration,
  updateAdmissionPluginsConfiguration,
  type EventRateLimitConfig,
  type EventRateLimitPluginConfiguration,
  type UserClusterAdmissionPluginsConfiguration,
} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {notify} from '@/lib/notify';
import {SavedNumber, Toggle} from '../settings-form';

const KEY = ['admission-plugins-configuration'];
const TYPES = [
  ['namespace', 'Namespace'],
  ['server', 'Server'],
  ['user', 'User'],
  ['sourceAndObject', 'SourceAndObject'],
] as const;
const LIMITS = [
  ['qps', 'QPS'],
  ['burst', 'Burst'],
  ['cacheSize', 'Cache Size'],
] as const;
const NEW_LIMIT = {qps: 50, burst: 100, cacheSize: 4096};

/** Belongs to the configuration of KKP, not to the global settings. The API replaces it as a whole. */
export function EventRateLimit(): ReactNode {
  const queryClient = useQueryClient();
  const {data, error} = useQuery({
    queryKey: KEY,
    queryFn: async ({signal}) =>
      ((await getAdmissionPluginsConfiguration({signal, throwOnError: true})).data ??
        {}) as UserClusterAdmissionPluginsConfiguration,
  });
  const {mutate} = useMutation({
    scope: {id: KEY[0]!},
    mutationFn: async (body: UserClusterAdmissionPluginsConfiguration) =>
      updateAdmissionPluginsConfiguration({body, throwOnError: true}),
    // Show the change at once.
    onMutate: body => queryClient.setQueryData(KEY, body),
    onSuccess: () => notify.success('Updated the Event Rate Limit configuration'),
    onSettled: () => queryClient.invalidateQueries({queryKey: KEY}),
  });

  if (!data) {
    // Without the current values, a change would overwrite them.
    return error ? <p className="text-sm">{error.message}</p> : <Spinner label="Loading the event rate limits" />;
  }
  const {enabled = false, enforced = false, defaultConfig} = data.eventRateLimit ?? {};
  const config: EventRateLimitConfig = defaultConfig ?? {};
  const save = (change: EventRateLimitPluginConfiguration): void =>
    mutate({eventRateLimit: {enabled, enforced, defaultConfig: config, ...change}});
  const used = TYPES.filter(([type]) => config[type]);

  return (
    <>
      <Toggle
        label="Default"
        checked={enabled}
        disabled={enforced}
        // The limits are removed together with the default.
        onChange={checked => save({enabled: checked, defaultConfig: checked ? config : {}})}
      />
      <Toggle
        label="Enforce"
        checked={enforced}
        onChange={checked => save(checked ? {enforced: true, enabled: true} : {enforced: false})}
      />
      {used.map(([type, name]) => (
        <fieldset key={type} className="flex flex-wrap items-end gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{name}</legend>
          {LIMITS.map(([limit, label]) => (
            <div key={limit}>
              <SavedNumber
                label={label}
                value={config[type]?.[limit]}
                min={1}
                step={10}
                disabled={!enabled}
                onSave={value => save({defaultConfig: {...config, [type]: {...config[type], [limit]: value}}})}
              />
            </div>
          ))}
          <RowAction
            label={`Delete ${name} limit`}
            icon={<Trash2 />}
            allowed={enabled && used.length > 1}
            reason={enabled ? 'At least one limit is required.' : 'Turn on the default to change the limits.'}
            onClick={() => save({defaultConfig: {...config, [type]: undefined}})}
          />
        </fieldset>
      ))}
      {enabled && used.length < TYPES.length && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Add limit for:</span>
          {TYPES.filter(([type]) => !config[type]).map(([type, name]) => (
            <Button
              key={type}
              variant="outline"
              size="sm"
              aria-label={`Add ${name} limit`}
              onClick={() => save({defaultConfig: {...config, [type]: NEW_LIMIT}})}
            >
              <Plus />
              {name}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
