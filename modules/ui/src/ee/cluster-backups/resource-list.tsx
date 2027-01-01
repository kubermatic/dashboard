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
  Badge,
  Button,
  Checkbox,
  Combobox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  ListPage,
  StatusBadge,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Search, Trash2} from '@kubermatic/ui-kit/icons';
import {useQueryClient} from '@tanstack/react-query';
import {createContext, use, useState, type ReactNode} from 'react';
import type {Cluster, LabelSelector} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {RelativeTime} from '@/components/relative-time';
import {useClusters} from '@/data/clusters';
import {useUserSettings} from '@/data/me';
import {useProjectId} from '@/data/projects';
import {useAdminSettings} from '@/data/settings';
import {usePermission} from '@/lib/permissions';
import {
  deleteClusterResource,
  phaseStatus,
  resourcesKey,
  useClusterResources,
  type ClusterResource,
  type ResourceKind,
} from './data';

const TEXTS = {
  clusterbackup: {title: 'Cluster Backups', type: 'Backup', plural: 'backups', deleted: 'backup'},
  clusterbackupschedule: {
    title: 'Cluster Schedules',
    type: 'Schedule',
    plural: 'schedules',
    deleted: 'schedule backup',
  },
  clusterrestore: {title: 'Cluster Restores', type: 'Restore', plural: 'restores', deleted: 'restore'},
} satisfies Record<ResourceKind, object>;

interface ResourceListProps<T extends ClusterResource> {
  kind: ResourceKind;
  /** Columns between the name and the namespaces. */
  columns: (cluster?: Cluster) => ColumnDef<T>[];
  /** Buttons above the list. There is no cluster when no cluster of the project uses backups. */
  actions?: (cluster?: Cluster) => ReactNode;
  rowActions?: (resource: T) => ReactNode;
}

interface Selection {
  names: ReadonlySet<string>;
  all: boolean;
  toggle: (name: string) => void;
  toggleAll: () => void;
}

const SelectionContext = createContext<Selection>({
  names: new Set(),
  all: false,
  toggle: () => undefined,
  toggleAll: () => undefined,
});

// Defined outside of the page, because a new function would create new checkboxes, which lose the focus.
const SELECTION_COLUMN = {
  id: 'select',
  enableSorting: false,
  header: () => <SelectAll />,
  cell: ({row}: {row: {original: ClusterResource}}) => <SelectRow name={row.original.name} />,
};

/** The backups, schedules or restores of one cluster. The user chooses the cluster. */
export function ResourceList<T extends ClusterResource>(props: ResourceListProps<T>): ReactNode {
  const {kind, columns, actions, rowActions} = props;
  const {title, type, plural} = TEXTS[kind];
  const projectId = useProjectId();
  const can = usePermission(projectId);
  const {itemsPerPage} = useUserSettings();
  const {enableClusterBackups} = useAdminSettings();
  const [clusterId, setClusterId] = useState<string>();
  const [query, setQuery] = useState('');
  const [names, setNames] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState<T>();
  const [deleting, setDeleting] = useState<T[]>();

  const allClusters = useClusters(projectId);
  const clusters = (allClusters.data?.clusters ?? []).filter(cluster => cluster.spec?.backupConfig);
  const cluster = clusters.find(({id}) => id === clusterId) ?? clusters[0];
  const resources = useClusterResources<T>(kind, projectId, cluster?.id);

  if (!enableClusterBackups) {
    return null;
  }

  const data = (resources.data ?? []).filter(({name}) => name.includes(query.trim()));
  const selected = data.filter(({name}) => names.has(name));
  const selection: Selection = {
    names,
    all: data.length > 0 && selected.length === data.length,
    toggle: name =>
      setNames(names.has(name) ? new Set([...names].filter(other => other !== name)) : new Set([...names, name])),
    toggleAll: () => setNames(new Set(selected.length === data.length ? [] : data.map(({name}) => name))),
  };
  const failed = allClusters.data ? resources : allClusters;

  return (
    <SelectionContext value={selection}>
      <ListPage
        title={title}
        actions={
          <>
            {selected.length > 0 && (
              <RowAction
                label="Delete selected"
                icon={<Trash2 />}
                allowed={can('clusterbackups', 'delete')}
                onClick={() => setDeleting(selected)}
              />
            )}
            {actions?.(cluster)}
          </>
        }
        toolbar={
          <>
            <Combobox
              aria-label="Cluster"
              className="w-64"
              options={clusters.map(({id, name}) => ({value: id!, label: name ?? id!}))}
              value={cluster?.id ?? null}
              loading={allClusters.isPending}
              placeholder={allClusters.isPending ? 'Loading...' : 'No Clusters Available'}
              clearable={false}
              onValueChange={id => {
                if (id) {
                  setClusterId(id);
                  setNames(new Set());
                }
              }}
            />
            <Input
              type="search"
              size="sm"
              aria-label="Search"
              placeholder="Search…"
              startAdornment={<Search />}
              className="max-w-xs"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setNames(new Set());
              }}
            />
          </>
        }
        enableSearch={false}
        data={data}
        columns={[
          SELECTION_COLUMN as ColumnDef<T>,
          {
            id: 'status',
            header: 'Status',
            accessorFn: ({spec}: T) => phaseStatus(spec.status).text,
            cell: ({row}) => <PhaseBadge resource={row.original} type={type} />,
          },
          {id: 'name', header: 'Name', accessorFn: ({name}: T) => name},
          ...columns(cluster),
          {
            id: 'namespaces',
            header: 'Namespaces',
            accessorFn: ({spec}: T) => spec.includedNamespaces?.length ?? 'all',
            cell: ({row: {original: resource}}) =>
              resource.spec.includedNamespaces?.length ? (
                <Button
                  variant="link"
                  aria-label={`Show the namespaces of ${resource.name}`}
                  onClick={() => setShown(resource)}
                >
                  {resource.spec.includedNamespaces.length}
                </Button>
              ) : (
                'all'
              ),
          },
          {
            id: 'created',
            header: 'Created',
            accessorFn: ({spec}: T) => spec.createdAt,
            cell: ({row}) => <RelativeTime value={row.original.spec.createdAt} />,
          },
          {
            id: 'actions',
            header: '',
            enableSorting: false,
            cell: ({row: {original: resource}}) => (
              <div className="flex justify-end gap-1">
                {rowActions?.(resource)}
                <RowAction
                  label={`Delete ${type}`}
                  icon={<Trash2 />}
                  allowed={can('clusterbackups', 'delete')}
                  onClick={() => setDeleting([resource])}
                />
              </div>
            ),
          },
        ]}
        getRowId={({name}) => name}
        loading={allClusters.isPending || (!!cluster && resources.isPending)}
        error={failed.data ? undefined : failed.error}
        onRetry={() => void failed.refetch()}
        emptyMessage={`No ${plural} available.`}
        initialSorting={[{id: 'name', desc: false}]}
        pageSize={itemsPerPage}
      />
      {shown && <NamespacesDialog resource={shown} onClose={() => setShown(undefined)} />}
      {deleting && (
        <DeleteResourcesDialog
          kind={kind}
          projectId={projectId}
          clusterId={cluster?.id ?? ''}
          resources={deleting}
          onDeleted={() => setNames(new Set())}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </SelectionContext>
  );
}

function SelectAll(): ReactNode {
  const {all, names, toggleAll} = use(SelectionContext);
  return (
    <Checkbox
      aria-label="Select all"
      checked={all}
      indeterminate={!all && names.size > 0}
      onCheckedChange={toggleAll}
    />
  );
}

function SelectRow({name}: {name: string}): ReactNode {
  const {names, toggle} = use(SelectionContext);
  return <Checkbox aria-label={`Select ${name}`} checked={names.has(name)} onCheckedChange={() => toggle(name)} />;
}

function PhaseBadge({resource, type}: {resource: ClusterResource; type: string}): ReactNode {
  const {tone, text} = phaseStatus(resource.spec.status);
  // Velero has no logs for schedules.
  const hasLogs = type !== 'Schedule' && ['error', 'warning', 'neutral'].includes(tone) && text !== 'Deleting';
  const hint = `Run "velero ${type.toLowerCase()} logs ${resource.name}" for more information`;
  return (
    <StatusBadge tone={tone} title={hasLogs ? hint : undefined}>
      {text}
    </StatusBadge>
  );
}

export function SelectorLabels({selector}: {selector?: LabelSelector}): ReactNode {
  return (
    <div className="flex flex-wrap gap-1">
      {Object.entries(selector?.matchLabels ?? {}).map(([key, value]) => (
        <Badge key={key} variant="outline">
          {value ? `${key}: ${value}` : key}
        </Badge>
      ))}
    </div>
  );
}

function NamespacesDialog({resource, onClose}: {resource: ClusterResource; onClose: () => void}): ReactNode {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Namespaces of {resource.name}</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-wrap gap-2">
          {resource.spec.includedNamespaces?.map(namespace => (
            <Badge key={namespace} variant="outline">
              {namespace}
            </Badge>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteResourcesDialogProps {
  kind: ResourceKind;
  projectId: string;
  clusterId: string;
  resources: ClusterResource[];
  onDeleted: () => void;
  onClose: () => void;
}

function DeleteResourcesDialog(props: DeleteResourcesDialogProps): ReactNode {
  const {kind, projectId, clusterId, resources, onDeleted, onClose} = props;
  const queryClient = useQueryClient();
  const {type, deleted} = TEXTS[kind];
  const single = resources.length === 1 ? resources[0]!.name : undefined;
  const queryKey = resourcesKey(kind, projectId, clusterId);

  const remove = async (): Promise<void> => {
    try {
      await Promise.all(
        resources.map(({name, spec}) => deleteClusterResource(kind, projectId, spec.clusterid ?? clusterId, name)),
      );
    } finally {
      // Some may be deleted even if others are not.
      void queryClient.invalidateQueries({queryKey});
    }
  };

  return (
    <DeleteDialog
      title={`Delete ${type}`}
      description={
        single ? (
          <>
            Delete <b>{single}</b> {type} permanently?
          </>
        ) : (
          <>
            Type <b>yes</b> to delete all selected {type}s permanently?
          </>
        )
      }
      confirmLabel={`Delete ${type}`}
      verify={single ?? 'yes'}
      onDelete={remove}
      success={single ? `Deleting the ${single} ${deleted}` : `Deleting the selected ${deleted}s`}
      invalidate={[]}
      onDeleted={onDeleted}
      onClose={onClose}
    />
  );
}

/** A button above the list, for users who may create backups. */
export function CreateAction({label, icon, onClick}: {label: string; icon: ReactNode; onClick: () => void}): ReactNode {
  const can = usePermission(useProjectId());
  return <PageAction label={label} icon={icon} allowed={can('clusterbackups', 'create')} onClick={onClick} />;
}
