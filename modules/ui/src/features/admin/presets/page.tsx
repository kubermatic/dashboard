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

import {Button, ListPage, Menu, MenuContent, MenuItem, MenuTrigger, type ColumnDef} from '@kubermatic/ui-kit';
import {EllipsisVertical, Eye, EyeOff, Plus} from '@kubermatic/ui-kit/icons';
import {useMutation, useQueryClient, type UseMutationResult} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {deletePreset, updatePresetStatus, type Preset, type PresetStats} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {Filter, toOptions} from '@/components/form-fields';
import {useDatacenters} from '@/data/datacenters';
import {useUserSettings} from '@/data/me';
import {providerName} from '@/lib/clusters';
import {notify} from '@/lib/notify';
import {ProviderBadges} from '../provider-badges';
import {ALL_PRESETS, usePresetProviders, usePresets, usePresetStats} from './data';
import {LinkagesDialog, ProvidersDialog} from './dialogs';
import {PresetWizard} from './wizard';

/** The statistics must be part of the data, because the table keeps the values of its cells until the data changes. */
type Row = Preset & PresetStats;

type Action = 'providers' | 'addProvider' | 'editProvider' | 'linkages' | 'delete';

interface StatusChange {
  preset: Preset;
  /** Empty for the whole preset. */
  provider?: string;
  enabled: boolean;
}

function usePresetStatus(): UseMutationResult<unknown, Error, StatusChange> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({preset, provider, enabled}: StatusChange) =>
      updatePresetStatus({
        path: {preset_name: preset.name ?? ''},
        query: provider ? {provider} : {},
        body: {enabled},
        throwOnError: true,
      }),
    onSuccess: (_, {preset, provider, enabled}) => {
      const action = enabled ? 'Enabled' : 'Disabled';
      notify.success(
        provider
          ? `${action} the ${provider} provider for the preset ${preset.name}`
          : `${action} the ${preset.name} preset`,
      );
      return queryClient.invalidateQueries({queryKey: ALL_PRESETS});
    },
  });
}

export function PresetsPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const [provider, setProvider] = useState('');
  const [datacenter, setDatacenter] = useState('');
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<{name?: string; action: Action}>();
  const presets = usePresets(provider, datacenter);
  const stats = usePresetStats(presets.data);
  const providers = usePresetProviders();
  const datacenters = (useDatacenters().data ?? []).filter(({spec}) => spec?.provider === provider);
  const status = usePresetStatus();

  const close = (): void => setOpen(undefined);
  const rows = (presets.data ?? []).map((preset): Row => ({...preset, ...stats[preset.name ?? '']}));
  // Read it from the list, so that a dialog shows the result of its changes.
  const selected = rows.find(({name}) => name === open?.name);

  const columns: ColumnDef<Row>[] = [
    {accessorKey: 'name', header: 'Name'},
    {
      id: 'providers',
      header: 'Providers',
      enableSorting: false,
      cell: ({row: {original: preset}}) => (
        <ProviderBadges
          providers={(preset.providers ?? []).map(({name = '', enabled}) => ({name, enabled: !!enabled}))}
          onShowAll={() => setOpen({name: preset.name, action: 'providers'})}
        />
      ),
    },
    {accessorKey: 'associatedClusters', header: 'Linked Clusters'},
    {accessorKey: 'associatedClusterTemplates', header: 'Linked Templates'},
    {
      accessorKey: 'enabled',
      header: 'Show',
      cell: ({row: {original: preset}}) => (
        <RowAction
          label={`${preset.enabled ? 'Shown' : 'Hidden'}. Hidden presets cannot be used to create new clusters.`}
          icon={preset.enabled ? <Eye /> : <EyeOff />}
          allowed={!status.isPending}
          reason="Saving"
          onClick={() => status.mutate({preset, enabled: !preset.enabled})}
        />
      ),
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: preset}}) => {
        const used = (preset.providers ?? []).map(({name}) => name as string);
        const items: [label: string, action: Action, disabled?: boolean][] = [
          ['Edit Preset', 'providers'],
          ['Add Provider', 'addProvider', providers.every(name => used.includes(name))],
          ['Edit Provider', 'editProvider'],
          ['View Linkages', 'linkages', !preset.associatedClusters && !preset.associatedClusterTemplates],
        ];
        return (
          <div className="flex justify-end">
            <Menu>
              <MenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${preset.name}`} />}>
                <EllipsisVertical />
              </MenuTrigger>
              <MenuContent align="end">
                {items.map(([label, action, disabled]) => (
                  <MenuItem key={action} disabled={disabled} onClick={() => setOpen({name: preset.name, action})}>
                    {label}
                  </MenuItem>
                ))}
                <MenuItem variant="destructive" onClick={() => setOpen({name: preset.name, action: 'delete'})}>
                  Delete Preset
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <ListPage
        title="Provider Presets"
        actions={
          <PageAction
            id="km-add-preset-btn"
            label="Create Preset"
            icon={<Plus />}
            allowed
            onClick={() => setCreating(true)}
          />
        }
        toolbar={
          <>
            <Filter
              label="Provider"
              value={provider}
              onChange={value => {
                setProvider(value);
                setDatacenter('');
              }}
              options={toOptions(providers, providerName)}
            />
            {provider && (
              <Filter
                label="Datacenter"
                value={datacenter}
                onChange={setDatacenter}
                options={toOptions(datacenters.map(({metadata}) => metadata?.name ?? ''))}
              />
            )}
          </>
        }
        data={rows}
        columns={columns}
        getRowId={preset => preset.name ?? ''}
        loading={presets.isPending}
        error={presets.data ? undefined : presets.error}
        onRetry={() => void presets.refetch()}
        emptyMessage="No presets available."
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {creating && <PresetWizard mode="create" onClose={() => setCreating(false)} />}
      {selected && open?.action === 'addProvider' && <PresetWizard mode="add" preset={selected} onClose={close} />}
      {selected && open?.action === 'editProvider' && <PresetWizard mode="edit" preset={selected} onClose={close} />}
      {selected && open?.action === 'providers' && (
        <ProvidersDialog
          preset={selected}
          busy={status.isPending}
          onChange={(provider, enabled) => status.mutate({preset: selected, provider, enabled})}
          onClose={close}
        />
      )}
      {selected && open?.action === 'linkages' && <LinkagesDialog name={selected.name ?? ''} onClose={close} />}
      {selected && open?.action === 'delete' && (
        <DeleteDialog
          title="Delete Preset"
          description={
            <>
              Delete <b>{selected.name}</b> preset permanently?
              <LinkWarning {...selected} />
            </>
          }
          onDelete={() => deletePreset({path: {preset_name: selected.name ?? ''}, throwOnError: true})}
          success={`Deleted the ${selected.name} preset`}
          invalidate={[ALL_PRESETS]}
          onClose={close}
        />
      )}
    </>
  );
}

function LinkWarning({associatedClusters: clusters, associatedClusterTemplates: templates}: PresetStats): ReactNode {
  const links = [
    clusters && `${clusters} ${clusters === 1 ? 'cluster' : 'clusters'}`,
    templates && `${templates} cluster ${templates === 1 ? 'template' : 'templates'}`,
  ].filter(Boolean);
  return (
    links.length > 0 &&
    ` This preset is linked to ${links.join(' and ')}. Use "View Linkages" from the actions menu to see details. Are you sure you want to continue?`
  );
}
