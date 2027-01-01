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
  Alert,
  Badge,
  ListPage,
  StatusDot,
  TooltipContent,
  TooltipRoot,
  TooltipTrigger,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Pencil, Plus, Trash2} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {deleteResourceQuota, type ResourceQuota} from '@/api/generated';
import {PageAction, RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {useUserSettings} from '@/data/me';
import {useFeatureGates} from '@/data/projects';
import type {Status} from '@/lib/clusters';
import {LIMITS, QUOTAS, useQuotas} from './data';
import {DefaultQuota} from './default-quota';
import {LimitMeter} from './limit-meter';
import {QuotaDialog} from './quota-dialog';

const nameOf = (quota: ResourceQuota): string => quota.subjectHumanReadableName || (quota.name ?? '');

export function QuotasPage(): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const quotas = useQuotas();
  const hasAccelerators = !!useFeatureGates().data?.kubeVirtAcceleratorQuota;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ResourceQuota>();
  const [removing, setRemoving] = useState<ResourceQuota>();

  const columns: ColumnDef<ResourceQuota>[] = [
    {
      id: 'project',
      header: 'Project',
      accessorFn: nameOf,
      cell: ({row: {original: quota}}) => (
        <span className="flex items-center gap-2">
          {nameOf(quota)}
          {quota.isDefault && (
            <TooltipRoot>
              <TooltipTrigger render={<Badge variant="secondary" tabIndex={0} />}>Default</TooltipTrigger>
              <TooltipContent>
                Project has been assigned the default project quota. This can be overridden by updating the quota values
                for this project.
              </TooltipContent>
            </TooltipRoot>
          )}
        </span>
      ),
    },
    ...LIMITS.map(([key, label]): ColumnDef<ResourceQuota> => ({
      id: key,
      header: label,
      accessorFn: quota => quota.quota?.[key],
      cell: ({row: {original: quota}}) =>
        quota.quota?.[key] !== undefined && (
          <div className="min-w-28">
            <LimitMeter hideLabel label={label} used={quota.status?.globalUsage?.[key]} limit={quota.quota[key]} />
          </div>
        ),
    })),
    ...(hasAccelerators
      ? [
          {
            id: 'accelerator',
            header: 'Accelerator',
            accessorFn: quota => quota.status?.globalAcceleratorAccounting?.activationPhase,
            cell: ({row}) => <AcceleratorStatus quota={row.original} />,
          } satisfies ColumnDef<ResourceQuota>,
        ]
      : []),
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: quota}}) => (
        <div className="flex justify-end gap-1">
          <RowAction label="Edit quota" icon={<Pencil />} allowed onClick={() => setEditing(quota)} />
          <RowAction
            id={`km-quota-delete-btn-${quota.name}`}
            label="Delete quota"
            icon={<Trash2 />}
            allowed={!quota.isDefault && !quota.acceleratorAccountingEnabled}
            reason={
              quota.isDefault
                ? 'Removing this Quota is not allowed since project has been assigned the default project quota. This can be overridden by updating the quota values for this project or by removing the default(global) project quota.'
                : 'Quotas with accelerator quota enabled cannot be deleted.'
            }
            onClick={() => setRemoving(quota)}
          />
        </div>
      ),
    },
  ];

  return (
    <div id="quotas-table" className="flex flex-col gap-6">
      <ListPage
        title="Project Quotas"
        actions={<PageAction label="Add Project Quota" icon={<Plus />} allowed onClick={() => setAdding(true)} />}
        enableSearch
        searchPlaceholder="Search"
        data={quotas.data ?? []}
        columns={columns}
        getRowId={quota => quota.name ?? ''}
        loading={quotas.isPending}
        error={quotas.data ? undefined : quotas.error}
        onRetry={() => void quotas.refetch()}
        emptyMessage="No quotas found"
        initialSorting={[{id: 'project', desc: false}]}
        pageSize={itemsPerPage}
      />
      <Alert tone="info">
        {hasAccelerators
          ? 'Accelerator quotas are only supported for the KubeVirt provider.'
          : 'GPU resources are not included in quota calculations.'}
      </Alert>
      <DefaultQuota />
      {adding && <QuotaDialog hasAccelerators={hasAccelerators} onClose={() => setAdding(false)} />}
      {editing && (
        <QuotaDialog quota={editing} hasAccelerators={hasAccelerators} onClose={() => setEditing(undefined)} />
      )}
      {removing && (
        <DeleteDialog
          title="Delete Quota"
          description={
            <>
              Delete quota for <b>{nameOf(removing)}</b>?
            </>
          }
          onDelete={() => deleteResourceQuota({path: {quota_name: removing.name ?? ''}, throwOnError: true})}
          success={`Deleting the ${nameOf(removing)} quota`}
          invalidate={[QUOTAS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </div>
  );
}

const TONES: Record<string, Status['tone']> = {Ready: 'success', Activating: 'pending', Blocked: 'error'};

function AcceleratorStatus({quota}: {quota: ResourceQuota}): ReactNode {
  const accounting = quota.status?.globalAcceleratorAccounting;
  if (!accounting) {
    return null;
  }
  const phase = accounting.activationPhase ?? '';
  const text = phase in TONES ? phase : 'Unknown';
  return (
    <span className="flex items-center gap-2">
      <StatusDot tone={TONES[phase] ?? 'neutral'} label="" aria-hidden />
      {text}
    </span>
  );
}
