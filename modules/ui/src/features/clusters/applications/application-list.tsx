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

import {Badge, DataTable, StatusBadge, type ColumnDef} from '@kubermatic/ui-kit';
import {Eye, Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import type {Application, ApplicationInstallation} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useAppConfig} from '@/config/config';
import {useUserSettings} from '@/data/me';
import {docsUrl} from '@/lib/docs';
import {
  idOf,
  isDefaulted,
  isEnforced,
  isSystem,
  logoOf,
  sourceOf,
  statusOf,
  titleOf,
  useDefinitionDetails,
  useDefinitions,
} from './data';
import {AddApplicationDialog, type AddApplicationDialogProps} from './dialogs';

type App = ApplicationInstallation;

const NO_PERMISSION = 'You have no permissions to edit applications in this cluster.';

interface ApplicationListProps {
  /** Without the ones that are not shown. */
  applications: App[];
  /** The ones that new applications must not collide with. */
  installed: Application[];
  /** Where the system applications belong to is KKP itself, so they cannot be added to a new cluster. */
  offerSystem?: boolean;
  /** A cluster that runs already. Its applications have a state and an age. */
  running?: boolean;
  canEdit?: boolean;
  /** Why nothing can be added at the moment. */
  blocked?: string;
  toolbar?: ReactNode;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyMessage: string;
  onAdd: AddApplicationDialogProps['onAdd'];
  adding?: boolean;
  onEdit: (application: App) => void;
  onDelete: (application: App) => void;
}

/** The applications of a cluster, or the ones for a new cluster. */
export function ApplicationList(props: ApplicationListProps): ReactNode {
  const {applications, installed, offerSystem, running, canEdit = true, blocked, toolbar, onAdd, onEdit} = props;
  const {config, version} = useAppConfig();
  const {itemsPerPage} = useUserSettings();
  const [open, setOpen] = useState(false);
  const definitions = useDefinitions();
  const available = (definitions.data ?? []).filter(definition => offerSystem || !isSystem(definition));
  // Installed applications know their method and source, the others get them from their definition.
  const {definitions: details} = useDefinitionDetails(
    applications.flatMap(({status, spec}) => (status ? [] : (spec?.applicationRef?.name ?? []))),
  );

  const definitionOf = ({spec}: App): (typeof available)[number] | undefined =>
    definitions.data?.find(({name}) => name === spec?.applicationRef?.name);
  const methodOf = ({status, spec}: App): string => {
    const definition = details.find(({name}) => name === spec?.applicationRef?.name);
    const method = status?.method || definition?.spec?.method || '';
    const version =
      status?.applicationVersion ??
      definition?.spec?.versions?.find(({version: name}) => name === spec?.applicationRef?.version);
    const source = sourceOf(version);
    return source && source !== method ? `${method} from ${source}` : method;
  };

  const columns: ColumnDef<App>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: application}}) => (
        <div id={`km-application-name-${application.name}`} className="flex flex-col items-start gap-1">
          {application.name} <TypeBadge application={application} />
        </div>
      ),
    },
    ...(running
      ? ([
          {
            id: 'status',
            header: 'Status',
            accessorFn: application => statusOf(application)?.text,
            cell: ({row}) => <Status application={row.original} />,
          },
        ] satisfies ColumnDef<App>[])
      : []),
    {
      id: 'application',
      header: 'Application',
      accessorFn: application => titleOf(definitionOf(application) ?? {name: application.spec?.applicationRef?.name}),
      cell: ({row, getValue}) => {
        const logo = logoOf(definitionOf(row.original) ?? {});
        return (
          <div className="flex items-center gap-2">
            {logo && <img src={logo} alt="" className="h-6 max-w-16 object-contain" />}
            {getValue<string>()}
          </div>
        );
      },
    },
    {id: 'version', header: 'Version', accessorFn: ({spec}) => spec?.applicationRef?.version, enableSorting: false},
    {id: 'method', header: 'Method', accessorFn: methodOf, enableSorting: false},
    {id: 'namespace', header: 'Namespace', accessorFn: ({spec}) => spec?.namespace?.name},
    ...(running
      ? ([
          {
            accessorKey: 'creationTimestamp',
            header: 'Added',
            enableSorting: false,
            cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
          },
        ] satisfies ColumnDef<App>[])
      : []),
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: application}}) => {
        const enforced = isEnforced(application);
        return (
          !application.deletionTimestamp && (
            <div className="flex justify-end gap-1">
              <RowAction
                id={`km-edit-application-${application.name}`}
                label={enforced ? 'View Application' : 'Edit Application'}
                icon={enforced ? <Eye /> : <Pencil />}
                allowed={canEdit}
                reason={NO_PERMISSION}
                onClick={() => onEdit(application)}
              />
              {!isSystem(application) && (
                <RowAction
                  id={`km-delete-application-${application.name}`}
                  label="Delete Application"
                  icon={<Trash2 />}
                  allowed={canEdit && !enforced}
                  reason={canEdit ? 'Enforced applications cannot be deleted.' : NO_PERMISSION}
                  onClick={() => props.onDelete(application)}
                />
              )}
            </div>
          )
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Install third party applications into a cluster.
        {!config.branding?.hide_documentation_links && (
          <>
            {' '}
            <a
              className="underline"
              href={docsUrl('tutorials-howtos/applications/', version)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Learn more about applications
            </a>
          </>
        )}
      </p>
      <DataTable
        caption="Applications"
        toolbar={
          <>
            {toolbar}
            <PageAction
              label="Add Application"
              icon={<Plus />}
              allowed={canEdit && !blocked && available.length > 0}
              reason={!canEdit ? NO_PERMISSION : (blocked ?? 'There are no applications available.')}
              onClick={() => setOpen(true)}
            />
          </>
        }
        data={applications}
        columns={columns}
        getRowId={idOf}
        loading={props.loading}
        error={props.error}
        onRetry={props.onRetry}
        emptyMessage={props.emptyMessage}
        enableSearch={applications.length > 0}
        searchPlaceholder="Search applications"
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {open && (
        <AddApplicationDialog
          definitions={available}
          installed={installed}
          busy={!!props.adding}
          onAdd={onAdd}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function TypeBadge({application}: {application: App}): ReactNode {
  if (isSystem(application)) {
    return <Badge variant="secondary">System</Badge>;
  }
  if (isEnforced(application)) {
    return <Badge variant="secondary">Enforced</Badge>;
  }
  return isDefaulted(application) && <Badge variant="secondary">Default</Badge>;
}

function Status({application}: {application: App}): ReactNode {
  const {tone, text, message} = statusOf(application) ?? {};
  return (
    text && (
      <div className="flex min-w-24 flex-col items-start gap-1">
        <StatusBadge tone={tone}>{text}</StatusBadge>
        {message && <span className="max-w-sm text-xs whitespace-normal text-muted-foreground">{message}</span>}
      </div>
    )
  );
}
