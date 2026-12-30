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
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Switch,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {useQuery} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {Link} from 'react-router';
import {getPresetLinkages, type Preset} from '@/api/generated';
import {ProviderLogo} from '@/components/logos';
import {providerName} from '@/lib/clusters';

interface ProvidersDialogProps {
  preset: Preset;
  busy: boolean;
  onChange: (provider: string, enabled: boolean) => void;
  onClose: () => void;
}

/** Turns the providers of a preset on and off. Every change is saved at once. */
export function ProvidersDialog({preset, busy, onChange, onClose}: ProvidersDialogProps): ReactNode {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Preset</DialogTitle>
          <DialogDescription>
            Edit <b>{preset.name}</b> provider preset. If a provider is disabled it will not be possible to create a
            cluster for the provider using this preset.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="flex flex-col divide-y">
            {(preset.providers ?? []).map(({name = '', enabled}) => (
              <li key={name}>
                <label className="flex items-center justify-between py-2 text-sm">
                  <ProviderLogo provider={name} />
                  <Switch checked={!!enabled} disabled={busy} onCheckedChange={next => onChange(name, next)} />
                </label>
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

interface Usage {
  id: string;
  type: 'Cluster' | 'Template';
  name?: string;
  url: string;
  project?: string;
  provider?: string;
}

const columns: ColumnDef<Usage>[] = [
  {accessorKey: 'type', header: 'Type'},
  {
    accessorKey: 'name',
    header: 'Name',
    cell: ({row: {original: usage}}) => (
      <Link to={usage.url} target="_blank" className="font-medium hover:underline">
        {usage.name}
      </Link>
    ),
  },
  {accessorKey: 'project', header: 'Project'},
  {
    id: 'provider',
    header: 'Provider',
    accessorFn: usage => providerName(usage.provider),
    cell: ({row}) => <ProviderLogo provider={row.original.provider} />,
  },
];

export function LinkagesDialog({name, onClose}: {name: string; onClose: () => void}): ReactNode {
  const usages = useQuery({
    queryKey: ['preset-linkages', name],
    queryFn: async ({signal}): Promise<Usage[]> => {
      const {data} = await getPresetLinkages({path: {preset_name: name}, signal, throwOnError: true});
      return [
        ...(data?.clusters ?? []).map(cluster => ({
          id: `cluster/${cluster.clusterId}`,
          type: 'Cluster' as const,
          name: cluster.clusterName,
          url: `/projects/${cluster.projectId}/clusters/${cluster.clusterId}`,
          project: cluster.projectName,
          provider: cluster.provider,
        })),
        ...(data?.clusterTemplates ?? []).map(template => ({
          id: `template/${template.templateId}`,
          type: 'Template' as const,
          name: template.templateName,
          url: `/projects/${template.projectId}/clustertemplates`,
          project: template.projectName,
          provider: template.provider,
        })),
      ];
    },
  });

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Preset Usages</DialogTitle>
          <DialogDescription>
            Displays usage details and associations of the <b>{name}</b> preset with clusters and cluster templates.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <DataTable
            caption="Preset Usages"
            data={usages.data ?? []}
            columns={columns}
            getRowId={usage => usage.id}
            loading={usages.isPending}
            error={usages.data ? undefined : usages.error}
            onRetry={() => void usages.refetch()}
            emptyMessage="No clusters or cluster templates are linked to this preset."
            initialSorting={[{id: 'name', desc: false}]}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
