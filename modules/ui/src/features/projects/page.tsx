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
import {Badge, ListPage, Spinner, StatusBadge, Switch, type ColumnDef} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router';
import type {Project} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {RelativeTime} from '@/components/relative-time';
import {useMe, usePatchUserSettings, useUserSettings} from '@/data/me';
import {useProjects} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {roleName} from '@/lib/permissions';
import {DefaultProjectRedirect} from '@/pages/project-index';
import {ADMINS_ONLY, useProjectRefusal} from './actions';
import {DeleteProjectDialog, ProjectDialog} from './dialogs';

export function ProjectsPage(): ReactNode {
  const navigate = useNavigate();
  const me = useMe();
  const refusal = useProjectRefusal();
  const settings = useAdminSettings();
  const {itemsPerPage, displayAllProjectsForAdmin} = useUserSettings();
  const patchSettings = usePatchUserSettings();
  const projects = useProjects(displayAllProjectsForAdmin);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Project>();
  const [removing, setRemoving] = useState<Project>();

  const columns: ColumnDef<Project>[] = [
    {
      accessorKey: 'name',
      header: 'Name',
      cell: ({row: {original: project}}) => <span id={`km-project-name-${project.name}`}>{project.name}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({row: {original: project}}) => (
        <StatusBadge tone={project.status === 'Active' ? 'success' : 'warning'}>{project.status}</StatusBadge>
      ),
    },
    {
      id: 'labels',
      header: 'Labels',
      enableSorting: false,
      accessorFn: ({labels = {}}) =>
        Object.entries(labels)
          .map(([key, value]) => (value ? `${key}: ${value}` : key))
          .join(', '),
      cell: ({getValue, row}) => (
        <span title={getValue<string>()}>{Object.keys(row.original.labels ?? {}).length}</span>
      ),
    },
    {accessorKey: 'id', header: 'ID'},
    {
      id: 'role',
      header: 'Role',
      accessorFn: project => roleName(me?.projects?.find(({id}) => id === project.id)?.group),
      cell: ({getValue}) =>
        getValue<string>() || (
          <Badge variant="secondary" title="You're not a member of this project.">
            External Project
          </Badge>
        ),
    },
    {id: 'clusters', header: 'Clusters', accessorFn: project => project.clustersNumber ?? 0},
    {
      id: 'owners',
      header: 'Owners',
      accessorFn: project => project.owners?.map(owner => owner.name).join(', ') ?? '',
    },
    {
      accessorKey: 'creationTimestamp',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.creationTimestamp} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: project}}) => {
        if (project.deletionTimestamp) {
          return <Spinner label="Deleting" />;
        }
        const noEdit = refusal(project, 'edit');
        const noDelete = refusal(project, 'delete');
        return (
          <div className="flex justify-end gap-1">
            <RowAction
              id={`km-edit-project-${project.name}`}
              label="Edit Project"
              icon={<Pencil />}
              allowed={!noEdit}
              reason={noEdit}
              onClick={() => setEditing(project)}
            />
            <RowAction
              id={`km-delete-project-${project.name}`}
              label="Delete Project"
              icon={<Trash2 />}
              allowed={!noDelete}
              reason={noDelete}
              onClick={() => setRemoving(project)}
            />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <DefaultProjectRedirect />
      <ListPage
        title="Projects"
        actions={
          <>
            {(me?.isAdmin || me?.isGlobalViewer) && (
              <label className="flex items-center gap-2 text-sm">
                Show All Projects
                <Switch
                  checked={!!displayAllProjectsForAdmin}
                  onCheckedChange={checked => patchSettings({displayAllProjectsForAdmin: checked})}
                />
              </label>
            )}
            <PageAction
              id="km-add-project-top-btn"
              label="Add Project"
              icon={<Plus />}
              allowed={!!me && (!!me.isAdmin || !settings.restrictProjectCreation)}
              reason={ADMINS_ONLY}
              onClick={() => setAdding(true)}
            />
          </>
        }
        data={projects.data ?? []}
        columns={columns}
        getRowId={project => project.id ?? ''}
        loading={projects.isPending}
        error={projects.data ? undefined : projects.error}
        onRetry={() => void projects.refetch()}
        emptyMessage="No projects available."
        enableSearch
        searchPlaceholder="Search projects"
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
        onRowClick={project => project.status === 'Active' && navigate(`/projects/${project.id}`)}
      />
      {adding && <ProjectDialog onClose={() => setAdding(false)} />}
      {editing && <ProjectDialog project={editing} onClose={() => setEditing(undefined)} />}
      {removing && <DeleteProjectDialog project={removing} onClose={() => setRemoving(undefined)} />}
    </>
  );
}
